import * as XLSX from "xlsx";
import { Op } from "sequelize";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { User } from "../models/userModel.js";
import {
    Employee,
    Department,
    Position,
    EmployeeSchedule,
    ShiftTemplate,
    RosterPattern,
    HRActivity,
    PayrollHandoff,
    HRNotification,
    LeaveRequest,
    Attendance,
    PayrollRecord,
    HRHoliday,
    OvertimeRecord
} from "../models/hrModel.js";


const safeUser = u => { const x = u.toJSON(); delete x.password; return x; };
const run = fn => async (req, res) => { try { await fn(req, res); } catch (e) { console.error(e); res.status(400).json({ error: e.message }); } };
const paging = req => ({ page: Math.max(1, Number.parseInt(req.query.page || "1", 10) || 1), limit: 10 });
async function paged(model, req, options={}) {
  if(req.query.all==="true") return model.findAll(options);
  const {page,limit}=paging(req); const {count,rows}=await model.findAndCountAll({...options,limit,offset:(page-1)*limit,distinct:true});
  return {data:rows,pagination:{page,limit,total:count,totalPages:Math.max(1,Math.ceil(count/limit)),hasPrevious:page>1,hasNext:page*limit<count}};
}
const includes = [
    {
        model: Department,
        as: "Department",
        attributes: ["id", "name"]
    },
    {
        model: Position,
        as: "Position",
        attributes: ["id", "title"]
    }
];
const actor = req => ({ actor_id: req.session?.user?.id || null, actor_name: req.session?.user?.name || req.session?.user?.email || "HR User" });
async function log(req, action, entity_type, entity_id, details) {
  await HRActivity.create({ ...actor(req), action, entity_type, entity_id: entity_id || null, details: details || "" });
}
async function notify(title, message, type="info") { await HRNotification.create({ title, message, type }); }

async function payrollSyncEvent(event, payload) {
  const endpoint = process.env.PAYROLL_API_URL;
  const token = process.env.PAYROLL_SYNC_TOKEN;

  if (!endpoint || !token) {
    console.error("Payroll sync configuration is missing.");
    return;
  }

  try {
    const response = await fetch(
      endpoint.replace(/\/$/, "") + "/api/integrations/hr/events",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": "Bearer " + token
        },
        body: JSON.stringify({
          source: "ApexStay HR",
          event,
          payload,
          occurred_at: new Date().toISOString()
        })
      }
    );

    const responseText = await response.text();

    if (!response.ok) {
      console.error("Payroll sync rejected:", {
        event,
        status: response.status,
        response: responseText
      });
      return;
    }

    console.log("Payroll sync successful:", event, responseText);

  } catch (error) {
    console.error("Payroll sync webhook failed:", error.message);
  }
}

const salaryByPosition = {
  "Kiosk Operator":755,"Reservation Agent":850,"HR Admin":850,
  "Event Coordinator":950,"Housekeeping Supervisor":960,
  "Inventory Manager":1200,"HR Manager":2300
};
function rateFor(employee) {
  const title=employee.HRPosition?.title||employee.Position?.title||"";
  const regular=Number(employee.HRPosition?.daily_rate||employee.Position?.daily_rate||salaryByPosition[title]||0);
  return ["Assistant","New Hire"].includes(employee.employment_category)?regular*0.95:regular;
}
function hoursBetween(start,end) {
  if(!start||!end)return 0;
  const [sh,sm]=start.split(":").map(Number),[eh,em]=end.split(":").map(Number);
  let a=sh*60+sm,b=eh*60+em;if(b<=a)b+=1440;
  return Math.max(0,(b-a)/60);
}
function nightHours(start,end) {
  if(!start||!end)return 0;
  const [sh,sm]=start.split(":").map(Number),[eh,em]=end.split(":").map(Number);
  let a=sh*60+sm,b=eh*60+em;if(b<=a)b+=1440;
  let total=0;
  for(let t=a;t<b;t++){const m=t%1440;if(m>=1320||m<360)total++;}
  return total/60;
}
function semiMonthlyWithholding(taxable) {
  const x=Math.max(0,taxable);
  if(x<=10417)return 0;
  if(x<=16666)return (x-10417)*0.15;
  if(x<=33332)return 937.50+(x-16667)*0.20;
  if(x<=83332)return 4270.70+(x-33333)*0.25;
  if(x<=333332)return 16770.70+(x-83333)*0.30;
  return 91770.70+(x-333333)*0.35;
}
function monthlyWithholding(taxable) {
  const x=Math.max(0,taxable);
  if(x<=20833)return 0;
  if(x<=33333)return (x-20833)*0.15;
  if(x<=66667)return 1875+(x-33333)*0.20;
  if(x<=166667)return 8541.80+(x-66667)*0.25;
  if(x<=666667)return 33541.80+(x-166667)*0.30;
  return 183541.80+(x-666667)*0.35;
}
function statutoryDeductions(periodBasic, periodGross, periodDays=15) {
  const divisor=periodDays>=26?1:2;
  const monthlyBasic=periodBasic*divisor;
  const msc=Math.min(35000,Math.max(5000,Math.ceil(monthlyBasic/500)*500));
  const sssMonthly=msc*0.05; // employee share; 10% employer share is recorded separately
  const philBase=Math.min(100000,Math.max(10000,monthlyBasic));
  const philEmployeeMonthly=philBase*0.05*0.5;
  const pagBase=Math.min(10000,Math.max(0,monthlyBasic));
  const pagEmployeeMonthly=pagBase*(monthlyBasic<=1500?0.01:0.02);
  const sss=sssMonthly/divisor,philhealth=philEmployeeMonthly/divisor,pagibig=pagEmployeeMonthly/divisor;
  const taxable=Math.max(0,periodGross-sss-philhealth-pagibig);
  const withholding=divisor===1?monthlyWithholding(taxable):semiMonthlyWithholding(taxable);
  return {sss:+sss.toFixed(2),philhealth:+philhealth.toFixed(2),pagibig:+pagibig.toFixed(2),withholding_tax:+withholding.toFixed(2),
    employer:{sss:+(msc*0.10/divisor).toFixed(2),philhealth:+(philBase*0.05*0.5/divisor).toFixed(2),pagibig:+(pagBase*0.02/divisor).toFixed(2),sss_ec:msc<=14500?10:30}};
}


export const dashboard = (req, res) => {
  if (!req.session.user) return res.redirect("/login");
  res.render("dashboard", { title: "Human Resources and Staff Management", user: req.session.user });
};

export const stats = run(async (req,res) => {
  const since = new Date(); since.setDate(since.getDate()-30);
  const [total,active,inactive,onLeave,archived,departments,onboarding,employees] = await Promise.all([
    Employee.count({where:{archived:false}}),
    Employee.count({where:{archived:false,employment_status:"Active"}}),
    Employee.count({where:{archived:false,employment_status:"Inactive"}}),
    Employee.count({where:{archived:false,employment_status:"On Leave"}}),
    Employee.count({where:{archived:true}}),
    Department.count(),
    Employee.count({where:{archived:false,hire_date:{[Op.gte]:since.toISOString().slice(0,10)}}}),
    Employee.findAll({where:{archived:false},include:includes})
  ]);
  const deptMap = new Map();
  for (const e of employees) {
    const name = e.Department?.name || "Unassigned";
    deptMap.set(name, (deptMap.get(name) || 0) + 1);
}
  const incomplete = employees.filter(e=>!e.phone || !e.department_id || !e.position_id).length;
  res.json({total,active,inactive,onLeave,archived,departments,onboarding,incomplete,byDepartment:[...deptMap].map(([name,count])=>({name,count})).sort((a,b)=>b.count-a.count)});
});

export const employees = run(async (req,res) => {
  const where = { archived: req.query.archived === "true" };
  if (req.query.status) where.employment_status = req.query.status;
  if (req.query.department_id) where.department_id = req.query.department_id;
  if (req.query.employment_type) where.employment_type = req.query.employment_type;
  if (req.query.q) { const q=`%${req.query.q}%`; where[Op.or]=["employee_code","first_name","last_name","email","phone"].map(k=>({[k]:{[Op.like]:q}})); }
  const result=await paged(Employee,req,{where,include:includes,order:[["last_name","ASC"],["first_name","ASC"]]});
  const rows=Array.isArray(result)?result:result.data;
  const accounts=await User.findAll({attributes:["email","account_status"]});
  const byEmail=new Map(accounts.map(a=>[a.email.toLowerCase(),a.account_status]));
  const mapped=rows.map(row=>({...row.toJSON(),user_account:byEmail.get(row.email.toLowerCase())||null}));
  if(Array.isArray(result))res.json(mapped);else{result.data=mapped;res.json(result);}
});
export const employee = run(async (req, res) => {
    const x = await Employee.findByPk(req.params.id, {
        include: [
            ...includes,
            {
                model: EmployeeSchedule,
                as: "Schedules",
                required: false,
                order: [["work_date", "DESC"]]
            }
        ]
    });

    if (!x) {
        return res.status(404).json({ error: "Employee not found" });
    }

    const account = await User.findOne({
        where: { email: x.email },
        attributes: ["account_status"]
    });

    res.json({
        ...x.toJSON(),
        user_account: account?.account_status || null
    });
});
function cleanEmployeeData(input) {
  const data = { ...input };

  for (const key of ["department_id", "position_id", "hire_date"]) {
    if (data[key] === "") data[key] = null;
  }

  return data;
}

export const createEmployee = run(async (req, res) => {
  const data = cleanEmployeeData(req.body);
  const x = await Employee.create(data);

  const position = x.position_id
    ? await Position.findByPk(x.position_id)
    : null;

  const employeePayload = {
    ...x.toJSON(),
    daily_rate: position ? Number(position.daily_rate) : 0
  };

  await log(req, "Created", "Employee", x.id,
    x.first_name + " " + x.last_name + " added to staff directory");

  await notify("Employee added",
    x.first_name + " " + x.last_name + " was added to the staff directory",
    "success");

  await payrollSyncEvent("employee.created", employeePayload);

  res.status(201).json(x);
});

export const updateEmployee = run(async (req, res) => {
  const x = await Employee.findByPk(req.params.id);
  if (!x) return res.status(404).json({ error: "Employee not found" });

  await x.update(cleanEmployeeData(req.body));

  const position = x.position_id
    ? await Position.findByPk(x.position_id)
    : null;

  const employeePayload = {
    ...x.toJSON(),
    daily_rate: position ? Number(position.daily_rate) : 0
  };

  await log(req, "Updated", "Employee", x.id,
    x.first_name + " " + x.last_name + " employee profile updated");

  await notify("Employee profile updated",
    x.first_name + " " + x.last_name + "'s record was updated",
    "info");

  await payrollSyncEvent("employee.updated", employeePayload);

  res.json(x);
});

export const archiveEmployee = run(async (req, res) => {
  const x = await Employee.findByPk(req.params.id);
  if (!x) return res.status(404).json({ error: "Employee not found" });

  await x.update({ archived: true });

  await log(req, "Archived", "Employee", x.id,
    x.first_name + " " + x.last_name + " archived");

  await notify("Employee archived",
    x.first_name + " " + x.last_name + " was archived",
    "warning");

  await payrollSyncEvent("employee.archived", x.toJSON());

  res.json({ message: "Employee archived" });
});

export const restoreEmployee = run(async (req, res) => {
  const x = await Employee.findByPk(req.params.id);
  if (!x) return res.status(404).json({ error: "Employee not found" });

  await x.update({ archived: false });

  await log(req, "Restored", "Employee", x.id,
    x.first_name + " " + x.last_name + " restored");

  await payrollSyncEvent("employee.restored", x.toJSON());

  res.json({ message: "Employee restored" });
});


export const departments = run(async (req, res) => {
    const result = await paged(Department, req, {
        include: [
            {
                model: Employee,
                as: "Employees",
                attributes: ["id"],
                where: { archived: false },
                required: false
            }
        ],
        order: [["name", "ASC"]]
    });

    const rows = Array.isArray(result) ? result : result.data;

    const mapped = rows.map(d => ({
        id: d.id,
        name: d.name,
        description: d.description,
        employee_count: d.Employees?.length || 0
    }));

    if (Array.isArray(result)) {
        res.json(mapped);
    } else {
        result.data = mapped;
        res.json(result);
    }
});

export const createDepartment = run(async (req,res) => {const d=await Department.create(req.body);await log(req,"Created","Department",d.id,`${d.name} department created`);res.status(201).json(d);});
export const updateDepartment = run(async (req,res) => {const x=await Department.findByPk(req.params.id);if(!x)return res.status(404).json({error:"Department not found"});await x.update(req.body);await log(req,"Updated","Department",x.id,`${x.name} department updated`);res.json(x);});
export const deleteDepartment = run(async (req,res) => {const x=await Department.findByPk(req.params.id);if(!x)return res.status(404).json({error:"Department not found"});const used=await Employee.count({where:{department_id:x.id}});if(used)return res.status(409).json({error:"This department is assigned to employees. Reassign them before deleting."});await x.destroy();await log(req,"Deleted","Department",x.id,`${x.name} department deleted`);res.json({message:"Department deleted"});});

export const positions = run(async (req, res) =>
    res.json(await paged(Position, req, {
        include: [
            {
                model: Department,
                as: "Department"
            }
        ],
        order: [["title", "ASC"]]
    }))
);
export const createPosition = run(async (req,res) => {const p=await Position.create(req.body);await log(req,"Created","Position",p.id,`${p.title} position created`);res.status(201).json(p);});
export const updatePosition = run(async (req,res) => {const x=await Position.findByPk(req.params.id);if(!x)return res.status(404).json({error:"Position not found"});await x.update(req.body);await log(req,"Updated","Position",x.id,`${x.title} position updated`);res.json(x);});
export const deletePosition = run(async (req,res) => {const x=await Position.findByPk(req.params.id);if(!x)return res.status(404).json({error:"Position not found"});const used=await Employee.count({where:{position_id:x.id}});if(used)return res.status(409).json({error:"This position is assigned to employees. Reassign them before deleting."});await x.destroy();await log(req,"Deleted","Position",x.id,`${x.title} position deleted`);res.json({message:"Position deleted"});});

export const users = run(async (req,res) => {const r=await paged(User,req,{order:[["id","DESC"]]});if(Array.isArray(r))res.json(r.map(safeUser));else{r.data=r.data.map(safeUser);res.json(r)}});
export const createUser = run(async (req,res) => {const {name,email,password,role="staff"}=req.body;if(!password)return res.status(400).json({error:"Password is required"});const u=await User.create({name,email,password:await bcrypt.hash(password,10),role,account_status:"Active"});await log(req,"Created","Staff Account",u.id,`${u.name} account created`);res.status(201).json(safeUser(u));});
export const updateUser = run(async (req,res) => {const u=await User.findByPk(req.params.id);if(!u)return res.status(404).json({error:"User not found"});const data={...req.body};if(data.password)data.password=await bcrypt.hash(data.password,10);else delete data.password;await u.update(data);await log(req,"Updated","Staff Account",u.id,`${u.name} account updated`);res.json(safeUser(u));});

export const schedules = run(async (req, res) => {
    const where = {};

    if (req.query.from || req.query.to) {
        where.work_date = {};
    }

    if (req.query.from) {
        where.work_date[Op.gte] = req.query.from;
    }

    if (req.query.to) {
        where.work_date[Op.lte] = req.query.to;
    }

    res.json(
        await paged(EmployeeSchedule, req, {
            where,
            include: [
                {
                    model: Employee,
                    as: "Employee",
                    attributes: [
                        "id",
                        "employee_code",
                        "first_name",
                        "last_name",
                        "employment_status"
                    ],
                    where: { archived: false },
                    required: false
                }
            ],
            order: [
                ["work_date", "ASC"],
                ["shift_start", "ASC"]
            ]
        })
    );
});
async function validateShift(data,excludeId=null){
  if(!data.shift_start||!data.shift_end||data.shift_start===data.shift_end)throw new Error("Enter a valid shift start and end time.");
  const approvedLeave=await LeaveRequest.findOne({where:{employee_id:data.employee_id,status:"Approved",start_date:{[Op.lte]:data.work_date},end_date:{[Op.gte]:data.work_date}}});
  if(approvedLeave)throw new Error(`Employee is on approved leave (${approvedLeave.start_date} to ${approvedLeave.end_date}) and cannot be scheduled.`);
  const existing=await EmployeeSchedule.findAll({where:{employee_id:data.employee_id,work_date:data.work_date,...(excludeId?{id:{[Op.ne]:excludeId}}:{})}});
  const toMinutes=t=>{const [h,m]=String(t).split(":").map(Number);return h*60+m;};
  const a=toMinutes(data.shift_start),b=toMinutes(data.shift_end)+(toMinutes(data.shift_end)<=a?1440:0);
  const clash=existing.some(s=>{const c=toMinutes(s.shift_start),d=toMinutes(s.shift_end)+(toMinutes(s.shift_end)<=c?1440:0);return a<d&&b>c;});
  if(clash)throw new Error("This employee already has an overlapping shift on that date.");
}
export const createSchedule = run(async (req,res) => {
  const {week_start, ...shiftData}=req.body;
  if(week_start){
    const start=new Date(`${week_start}T00:00:00Z`);
    if(Number.isNaN(start.getTime()))throw new Error("Choose a valid weekly cycle start date.");
    if(start.getUTCDay()!==1)throw new Error("Weekly cycle must start on a Monday.");
    const created=[];
    for(let i=0;i<7;i++){
      const day=new Date(start);day.setUTCDate(start.getUTCDate()+i);
      const work_date=day.toISOString().slice(0,10);
      const data={...shiftData,work_date};
      await validateShift(data);
      created.push(data);
    }
    const saved=[];
    for(const data of created) saved.push(await EmployeeSchedule.create(data));
    for(const row of saved){
      await log(req,"Assigned Shift","Schedule",row.id,`Weekly ${row.shift_type} shift assigned for ${row.work_date}`);
      await payrollSyncEvent("schedule.assigned",row.toJSON());
    }
    await notify("Weekly shift assigned",`A ${shiftData.shift_type||""} shift was assigned for ${week_start} to ${saved[6].work_date}.`,"success");
    return res.status(201).json({message:"Weekly shift assigned",count:saved.length,schedules:saved});
  }
  await validateShift(req.body);const s=await EmployeeSchedule.create(req.body);await log(req,"Assigned Shift","Schedule",s.id,`Shift assigned for ${s.work_date}`);await notify("Schedule assigned",`A staff shift was assigned for ${s.work_date}`,"success");await payrollSyncEvent("schedule.assigned",s.toJSON());res.status(201).json(s);
});
export const updateSchedule = run(async (req,res) => {const x=await EmployeeSchedule.findByPk(req.params.id);if(!x)return res.status(404).json({error:"Schedule not found"});const data={...x.toJSON(),...req.body};await validateShift(data,x.id);await x.update(req.body);await log(req,"Updated","Schedule",x.id,`Schedule updated for ${x.work_date}`);await notify("Schedule updated",`Shift updated for ${x.work_date}`,"success");await payrollSyncEvent("schedule.updated",x.toJSON());res.json(x);});
export const deleteSchedule = run(async (req,res) => {const x=await EmployeeSchedule.findByPk(req.params.id);if(!x)return res.status(404).json({error:"Schedule not found"});await x.destroy();await log(req,"Deleted","Schedule",x.id,"Schedule removed");await notify("Schedule deleted","An assigned shift was removed.","success");await payrollSyncEvent("schedule.deleted",{id:x.id,employee_id:x.employee_id,work_date:x.work_date});res.json({message:"Schedule deleted"});});

// GET all available shift templates
export const shiftTemplates = run(async (req, res) => {
    const templates = await ShiftTemplate.findAll({
        order: [["shift_start", "ASC"]]
    });

    res.json(templates);
});


// UPDATE shift capacity (maximum 1 or 2 employees)
export const updateShiftCapacity = run(async (req, res) => {
    const { max_employees } = req.body;

    const capacity = Number(max_employees);

    if (![1, 2].includes(capacity)) {
        return res.status(400).json({
            error: "Shift capacity must be either 1 or 2."
        });
    }

    const template = await ShiftTemplate.findOne({
        where: {
            shift_code: req.params.shift_code
        }
    });

    if (!template) {
        return res.status(404).json({
            error: "Shift template not found."
        });
    }

    await template.update({
        max_employees: capacity
    });

    await log(
        req,
        "Updated",
        "Shift Template",
        template.id,
        `${template.shift_code} capacity updated to ${capacity}`
    );

    res.json({
        message: "Shift capacity updated successfully.",
        template
    });
});

// SAVE EMPLOYEE 7-DAY ROSTER PATTERN
export const saveRosterPattern = run(async (req, res) => {
    const { employee_id, rotation_group, patterns } = req.body;

    if (!employee_id || !rotation_group || !Array.isArray(patterns)) {
        return res.status(400).json({
            error: "Employee, rotation group, and patterns are required."
        });
    }

    if (patterns.length !== 7) {
        return res.status(400).json({
            error: "A roster pattern must contain exactly 7 days."
        });
    }

    const allowedGroups = ["Front Desk", "Night Audit"];

    if (!allowedGroups.includes(rotation_group)) {
        return res.status(400).json({
            error: "Invalid rotation group."
        });
    }

    const allowedShifts = rotation_group === "Front Desk"
        ? ["AM", "PM", "MID", "OFF"]
        : ["NA", "OFF"];

    const employee = await Employee.findByPk(employee_id);

    if (!employee) {
        return res.status(404).json({
            error: "Employee not found."
        });
    }

    const days = patterns.map(p => Number(p.day_of_week));

    if (
        new Set(days).size !== 7 ||
        days.some(day => !Number.isInteger(day) || day < 0 || day > 6)
    ) {
        return res.status(400).json({
            error: "Each day of the week must appear exactly once (0-6)."
        });
    }

    for (const pattern of patterns) {
        if (!allowedShifts.includes(pattern.shift_code)) {
            return res.status(400).json({
                error: `Shift ${pattern.shift_code} is not allowed for ${rotation_group}.`
            });
        }
    }

    for (const pattern of patterns) {
        const existing = await RosterPattern.findOne({
            where: {
                employee_id,
                day_of_week: pattern.day_of_week
            }
        });

        const data = {
            employee_id,
            day_of_week: pattern.day_of_week,
            shift_code: pattern.shift_code,
            rotation_group,
            is_active: true
        };

        if (existing) {
            await existing.update(data);
        } else {
            await RosterPattern.create(data);
        }
    }

    await log(
        req,
        "Saved",
        "Roster Pattern",
        employee_id,
        `${rotation_group} 7-day roster pattern saved.`
    );

    res.json({
        message: "7-day roster pattern saved successfully.",
        employee_id,
        rotation_group
    });
});

// GET SAVED 7-DAY ROSTER PATTERNS
export const rosterPatterns = run(async (req, res) => {
    const where = {};

    if (req.query.employee_id) {
        where.employee_id = req.query.employee_id;
    }

    if (req.query.rotation_group) {
        where.rotation_group = req.query.rotation_group;
    }

    const patterns = await RosterPattern.findAll({
        where,
        include: [{
            model: Employee,
            as: "Employee",
            attributes: [
                "id",
                "employee_code",
                "first_name",
                "last_name",
                "employment_status"
            ]
        }],
        order: [
            ["employee_id", "ASC"],
            ["day_of_week", "ASC"]
        ]
    });

    res.json(patterns);
});

// GENERATE WEEKLY ROTATING ROSTER
export const generateWeeklyRoster = run(async (req, res) => {
    const { start_date, rotation_week } = req.body;
    const week = Number(rotation_week);

    if (!start_date || ![1, 2, 3].includes(week)) {
        throw new Error("A Monday start date and rotation week (1, 2, or 3) are required.");
    }

    const startDate = new Date(`${start_date}T00:00:00.000Z`);

    if (
        Number.isNaN(startDate.getTime()) ||
        startDate.toISOString().slice(0, 10) !== start_date ||
        startDate.getUTCDay() !== 1
    ) {
        throw new Error("The roster start date must be a valid Monday.");
    }

    const rotations = {
        1: { AM: "AM", PM: "PM", MID: "MID" },
        2: { AM: "PM", PM: "MID", MID: "AM" },
        3: { AM: "MID", PM: "AM", MID: "PM" }
    };

    const patterns = await RosterPattern.findAll({
        where: { is_active: true },
        include: [{
            model: Employee,
            as: "Employee",
            where: { archived: false },
            required: true
        }],
        order: [
            ["employee_id", "ASC"],
            ["day_of_week", "ASC"]
        ]
    });

    if (!patterns.length) {
        throw new Error("No active roster patterns found.");
    }

    const templates = await ShiftTemplate.findAll();
    const templateMap = new Map(
        templates.map(t => [t.shift_code, t])
    );

    const grouped = {};

    for (const pattern of patterns) {
        if (!grouped[pattern.employee_id]) {
            grouped[pattern.employee_id] = [];
        }

        grouped[pattern.employee_id].push(pattern);
    }

    const schedules = [];
    const capacityCounts = {};

    const endDate = new Date(
        startDate.getTime() + 6 * 86400000
    ).toISOString().slice(0, 10);

    const existingSchedules = await EmployeeSchedule.findAll({
        where: {
            work_date: {
                [Op.gte]: start_date,
                [Op.lte]: endDate
            }
        }
    });

    for (const [employeeId, employeePatterns] of Object.entries(grouped)) {
        if (employeePatterns.length !== 7) {
            throw new Error(
                `Employee ${employeeId} must have exactly 7 saved roster patterns.`
            );
        }

        const dayMap = new Map(
            employeePatterns.map(p => [p.day_of_week, p])
        );

        for (let day = 0; day < 7; day++) {
            const dayOfWeek = (day + 1) % 7;

            if (!dayMap.has(dayOfWeek)) {
                throw new Error(
                    `Employee ${employeeId} has an incomplete weekly pattern.`
                );
            }

            const date = new Date(
                startDate.getTime() + day * 86400000
            ).toISOString().slice(0, 10);

            const pattern = dayMap.get(dayOfWeek);
            const baseCode = pattern.shift_code;

            // Keep fixed OFF days
            if (baseCode === "OFF") continue;

            // Check approved leave
            const approvedLeave = await LeaveRequest.findOne({
                where: {
                    employee_id: Number(employeeId),
                    status: "Approved",
                    start_date: { [Op.lte]: date },
                    end_date: { [Op.gte]: date }
                }
            });

            if (approvedLeave) {
                throw new Error(
                    `Employee ${employeeId} has approved leave on ${date}. Cannot generate roster.`
                );
            }

            let shiftCode = baseCode;

            // Front Desk rotation
            if (pattern.rotation_group === "Front Desk") {
                shiftCode = rotations[week][baseCode];

                if (!shiftCode) {
                    throw new Error(
                        `Invalid Front Desk shift ${baseCode} for employee ${employeeId}.`
                    );
                }
            }
            // Night Audit remains fixed
            else if (pattern.rotation_group === "Night Audit") {
                if (baseCode !== "NA") {
                    throw new Error(
                        "Night Audit employees can only have NA or OFF shifts."
                    );
                }
            } else {
                throw new Error(
                    `Invalid rotation group for employee ${employeeId}.`
                );
            }

            const template = templateMap.get(shiftCode);

            if (!template) {
                throw new Error(
                    `Shift template ${shiftCode} was not found.`
                );
            }

            const alreadyScheduled = existingSchedules.some(s =>
                Number(s.employee_id) === Number(employeeId) &&
                String(s.work_date).slice(0, 10) === date
            );

            if (alreadyScheduled) {
                throw new Error(
                    `Employee ${employeeId} already has a schedule on ${date}.`
                );
            }

            const capacityKey = `${date}_${shiftCode}`;

            capacityCounts[capacityKey] =
                (capacityCounts[capacityKey] || 0) + 1;

            const existingCount = existingSchedules.filter(s =>
                String(s.work_date).slice(0, 10) === date &&
                s.shift_start === template.shift_start &&
                s.shift_end === template.shift_end
            ).length;

            if (
                capacityCounts[capacityKey] + existingCount >
                template.max_employees
            ) {
                throw new Error(
                    `${shiftCode} capacity exceeded on ${date}. Maximum: ${template.max_employees}.`
                );
            }

            schedules.push({
                employee_id: Number(employeeId),
                work_date: date,
                shift_start: template.shift_start,
                shift_end: template.shift_end,
                shift_type: shiftCode,
                break_minutes: 60,
                lunch_break_minutes: 0,
                dinner_break_minutes: 0,
                notes: `Generated roster - Rotation Week ${week}`
            });
        }
    }

    if (!schedules.length) {
        throw new Error("No schedules to generate.");
    }

    await EmployeeSchedule.bulkCreate(schedules);

    await log(
        req,
        "Generated",
        "Weekly Roster",
        null,
        `Rotation Week ${week}, starting ${start_date}.`
    );

    res.status(201).json({
        message: "Weekly roster generated successfully.",
        start_date,
        rotation_week: week,
        total_schedules: schedules.length
    });
});


export const payrollShare = run(async (req,res) => {
  const ids=Array.isArray(req.body.employee_ids)?req.body.employee_ids.map(Number).filter(Number.isInteger):[];
  const where={archived:false,employment_status:"Active"};if(ids.length)where.id={[Op.in]:ids};
  const rows=await Employee.findAll({where,include:includes,order:[["last_name","ASC"]]});
  if(!rows.length)return res.status(400).json({error:"No active employees available to share."});
  const reference=`HR-PAY-${Date.now()}`;
  const payload=[]; for(const x of rows){const [attendance,approved_leave,shifts]=await Promise.all([Attendance.findAll({where:{employee_id:x.id},order:[["attendance_date","DESC"]],limit:100}),LeaveRequest.findAll({where:{employee_id:x.id,status:{[Op.in]:["Pending","Approved"]}},order:[["start_date","DESC"]]}),EmployeeSchedule.findAll({where:{employee_id:x.id},order:[["work_date","DESC"]],limit:100})]);payload.push({employee_id:x.id,employee_code:x.employee_code,name:`${x.first_name} ${x.last_name}`,email:x.email,phone:x.phone,department: x.HRDepartment?.name || "",position:x.Position?.title||"",daily_rate:rateFor(x),employment_category:x.employment_category,employment_status:x.employment_status,employment_type:x.employment_type,hire_date:x.hire_date,attendance:attendance.map(a=>a.toJSON()),leave_requests:approved_leave.map(l=>l.toJSON()),assigned_shifts:shifts.map(sh=>sh.toJSON())});}
  const handoff=await PayrollHandoff.create({reference_code:reference,employee_count:rows.length,employee_ids:rows.map(x=>x.id),payload,status:"Ready for Payroll",created_by:actor(req).actor_name});
  await log(req,"Shared with Payroll","Payroll Handoff",handoff.id,`${rows.length} employee records shared with Payroll`);
  await payrollSyncEvent("hr.payroll.handoff",{reference_code:reference,employees:payload});
  res.status(201).json({message:"Employee, attendance, leave and shift information prepared for Payroll",reference_code:reference,employee_count:rows.length,employees:payload,handoff});
});
export const payrollHandoffs = run(async (req,res) => res.json(await PayrollHandoff.findAll({attributes:{exclude:["payload"]},order:[["created_at","DESC"]],limit:30})));
export const receiveApprovedOvertime = run(async (req, res) => {
    // Verify shared API token
    const expectedToken = process.env.PAYROLL_SYNC_TOKEN;
    const authHeader = req.get("authorization") || "";
    const receivedToken = authHeader.startsWith("Bearer ")
        ? authHeader.slice(7)
        : "";

    if (!expectedToken) {
        return res.status(500).json({
            success: false,
            message: "PAYROLL_SYNC_TOKEN is not configured."
        });
    }

    const expected = Buffer.from(expectedToken);
    const received = Buffer.from(receivedToken);

    const validToken =
        expected.length === received.length &&
        crypto.timingSafeEqual(expected, received);

    if (!validToken) {
        return res.status(401).json({
            success: false,
            message: "Unauthorized."
        });
    }

    // Validate event
    const { event, payload } = req.body || {};

    if (event !== "overtime.approved" || !payload) {
        return res.status(400).json({
            success: false,
            message: "Invalid overtime event."
        });
    }

    const {
        overtime_request_id,
        employee_id,
        employee_name,
        work_date,
        approved_hours,
        approved_by,
        decision_note
    } = payload;

    if (
        !Number.isInteger(Number(overtime_request_id)) ||
        Number(overtime_request_id) <= 0 ||
        !Number.isInteger(Number(employee_id)) ||
        Number(employee_id) <= 0 ||
        !work_date ||
        !Number.isFinite(Number(approved_hours)) ||
        Number(approved_hours) <= 0
    ) {
        return res.status(400).json({
            success: false,
            message: "Invalid approved overtime details."
        });
    }

    // Verify employee exists in HR
    const employee = await Employee.findByPk(Number(employee_id));

    if (!employee) {
        return res.status(404).json({
            success: false,
            message: "Employee not found in HR."
        });
    }

    // Prevent duplicate records
    const existing = await OvertimeRecord.findOne({
        where: {
            overtime_request_id: Number(overtime_request_id)
        }
    });

    const overtimeData = {
    overtime_request_id: Number(overtime_request_id),
    employee_id: Number(employee_id),
    employee_name: employee_name || (employee.first_name + " " + employee.last_name),
    work_date,
    approved_hours: Number(approved_hours),
    approved_by: approved_by || null,
    decision_note: decision_note || null,
    source: "ApexStay Timekeeping"
};

    let row;

    if (existing) {
        await existing.update(overtimeData);
        row = existing;
    } else {
        row = await OvertimeRecord.create(overtimeData);
    }

    return res.status(200).json({
        success: true,
        message: "Approved overtime received successfully.",
        overtime: row
    });
});
export const payrollHandoff = run(async (req,res) => {const h=await PayrollHandoff.findOne({where:{reference_code:req.params.reference_code}});if(!h)return res.status(404).json({error:"Payroll handoff not found"});res.json(h)});
export const activities = run(async (req,res) => res.json(await paged(HRActivity,req,{order:[["created_at","DESC"]]})));
export const notifications = run(async (req,res) => res.json(await paged(HRNotification,req,{order:[["created_at","DESC"]]})));
export const markNotificationRead = run(async (req,res) => {const n=await HRNotification.findByPk(req.params.id);if(!n)return res.status(404).json({error:"Notification not found"});await n.update({is_read:true});res.json(n);});


const employeeInclude = {
    model: Employee,
    as: "Employee",
    attributes: [
        "id",
        "employee_code",
        "first_name",
        "last_name",
        "employment_status"
    ],
    where: { archived: false },
    required: false
};
export const leaveRequests = run(async (req,res) => {
  const where={}; if(req.query.status) where.status=req.query.status;
  res.json(await paged(LeaveRequest,req,{where,include:[employeeInclude],order:[["created_at","DESC"]]}));
});
export const createLeaveRequest = run(async (req,res) => {
  const data={...req.body};
  if(!data.employee_id) throw new Error("Select an employee.");
  if(data.end_date < data.start_date) throw new Error("End date must not be before start date.");
  const emp=await Employee.findByPk(data.employee_id);
  if(!emp || emp.archived) throw new Error("Employee not found.");
  if(!data.start_date||!data.end_date||!data.reason)throw new Error("Complete all required leave fields.");
  const conflict=await LeaveRequest.findOne({where:{employee_id:emp.id,status:{[Op.in]:["Pending","Approved"]},start_date:{[Op.lte]:data.end_date},end_date:{[Op.gte]:data.start_date}}});
  if(conflict)throw new Error("This employee already has a pending or approved leave request covering these dates.");
  const annualLimit=Number(process.env.ANNUAL_LEAVE_LIMIT||15);
  const year=String(data.start_date).slice(0,4);
  const usedRows=await LeaveRequest.findAll({where:{employee_id:emp.id,status:"Approved",start_date:{[Op.gte]:`${year}-01-01`},end_date:{[Op.lte]:`${year}-12-31`}}});
  const used=usedRows.reduce((sum,r)=>sum+Number(r.days||0),0);
  const requested=Math.max(1,Math.round((new Date(data.end_date)-new Date(data.start_date))/86400000)+1);
  if(used+requested>annualLimit)throw new Error(`Leave limit exceeded. Approved leave used: ${used} day(s); annual allowance: ${annualLimit} day(s).`);
  const days=Math.max(1,Math.round((new Date(data.end_date)-new Date(data.start_date))/86400000)+1);
  const row=await LeaveRequest.create({...data,days});
  await log(req,"Submitted","Leave Request",row.id,`${emp.first_name} ${emp.last_name} submitted a ${data.leave_type} request`);
  await notify("New leave request",`${emp.first_name} ${emp.last_name} submitted a leave request`,"info");
  await payrollSyncEvent("leave.submitted",row.toJSON());
  res.status(201).json(row);
});
export const reviewLeaveRequest = run(async (req,res) => {
  const row=await LeaveRequest.findByPk(req.params.id); if(!row)return res.status(404).json({error:"Leave request not found"});
  const {status,review_note=""}=req.body; if(!["Approved","Rejected"].includes(status))throw new Error("Choose Approved or Rejected.");
  await row.update({status,review_note,reviewed_by:actor(req).actor_name});
  const emp=await Employee.findByPk(row.employee_id);
  if(status==="Approved") {
    await EmployeeSchedule.destroy({where:{employee_id:row.employee_id,work_date:{[Op.between]:[row.start_date,row.end_date]}}});
    if(emp){const today=new Date().toLocaleDateString("en-CA",{timeZone:"Asia/Manila"});await emp.update({employment_status:row.start_date<=today&&row.end_date>=today?"On Leave":"Active"});}
  } else if(emp) {
    const stillOnLeave=await LeaveRequest.findOne({where:{employee_id:emp.id,status:"Approved",id:{[Op.ne]:row.id},start_date:{[Op.lte]:new Date().toISOString().slice(0,10)},end_date:{[Op.gte]:new Date().toISOString().slice(0,10)}}});
    if(!stillOnLeave) await emp.update({employment_status:"Active"});
  }
  await log(req,status,"Leave Request",row.id,`Leave request ${status.toLowerCase()}`);
  await notify(`Leave ${status.toLowerCase()}`,`Leave request for employee #${row.employee_id} was ${status.toLowerCase()}.`,"success");
  await payrollSyncEvent("leave.reviewed",row.toJSON());
  res.json(row);
});
export const attendanceRecords = run(async (req,res) => {
  const where={}; if(req.query.date)where.attendance_date=req.query.date; if(req.query.employee_id)where.employee_id=req.query.employee_id;
  res.json(await paged(Attendance,req,{where,include:[employeeInclude],order:[["attendance_date","DESC"],["id","DESC"]]}));
});
export const saveAttendance = run(async (req,res) => {
  const {employee_id,attendance_date,check_in=null,check_out=null,morning_in=null,morning_out=null,afternoon_in=null,afternoon_out=null,night_in=null,night_out=null,lunch_break_minutes=0,dinner_break_minutes=0,break_minutes=0,status="Present",notes=""}=req.body;
  if(!employee_id||!attendance_date)throw new Error("Employee and date are required.");
  const emp=await Employee.findByPk(employee_id);if(!emp||emp.archived)throw new Error("Employee not found.");
  const leave=await LeaveRequest.findOne({where:{employee_id,status:"Approved",start_date:{[Op.lte]:attendance_date},end_date:{[Op.gte]:attendance_date}}});
  if(leave&&status!=="On Leave")throw new Error("This employee has approved leave on the selected date.");
const values = {
    check_in: leave ? null : check_in,
    check_out: leave ? null : check_out,

    morning_in: leave ? null : morning_in,
    morning_out: leave ? null : morning_out,

    afternoon_in: leave ? null : afternoon_in,
    afternoon_out: leave ? null : afternoon_out,

    night_in: leave ? null : night_in,
    night_out: leave ? null : night_out,

    lunch_break_minutes: leave ? 0 : Number(lunch_break_minutes) || 0,
    dinner_break_minutes: leave ? 0 : Number(dinner_break_minutes) || 0,
    break_minutes: leave ? 0 : Number(break_minutes) || 0,

    status: leave ? "On Leave" : status,

    notes: leave
        ? (notes || "Approved leave")
        : notes
};
  const [row,created]=await Attendance.findOrCreate({where:{employee_id,attendance_date},defaults:{employee_id,attendance_date,...values}});
  if(!created)await row.update(values);
  await log(req,created?"Recorded":"Updated","Attendance",row.id,`Attendance ${row.status} for ${attendance_date}`);
  await notify("Attendance saved",`Attendance for ${emp.first_name} ${emp.last_name} was saved for ${attendance_date}.`,"success");
  await payrollSyncEvent("attendance.saved",row.toJSON());
  res.status(created?201:200).json(row);
});
export const payrollRecords = run(async (req, res) =>
    res.json(
        await paged(PayrollRecord, req, {
            include: [
                {
                    model: Employee,
                    as: "Employee",
                    where: { archived: false },
                    required: false,
                    include: [
                        {
                            model: Position,
                            as: "Position"
                        }
                    ]
                }
            ],
            order: [["created_at", "DESC"]]
        })
    )
);
export const preparePayroll = run(async (req,res) => {
  const {employee_id,pay_period_start,pay_period_end}=req.body;
  if(!employee_id||!pay_period_start||!pay_period_end)throw new Error("Employee and pay period are required.");
  if(pay_period_end<pay_period_start)throw new Error("Pay period end must not be before start.");
const employee = await Employee.findByPk(employee_id, {
    include: [{
        model: EmployeeSchedule,
        as: "Schedules"
    }]
});
 const existing = await PayrollRecord.findOne({
    where: {
        employee_id,
        pay_period_start,
        pay_period_end
    }
});

if (existing?.status === "Released") {
    throw new Error("Released payroll cannot be recomputed.");
}

    
  const records=await Attendance.findAll({where:{employee_id,attendance_date:{[Op.between]:[pay_period_start,pay_period_end]},status:{[Op.in]:["Present","Late","Half Day"]}}});
  const assigned = await EmployeeSchedule.findAll({
    where: {
        employee_id,
        work_date: {
            [Op.between]: [pay_period_start, pay_period_end]
        }
    }
});

// ADD THIS
const scheduledDates = new Set(
    assigned.map(schedule =>
        String(schedule.work_date).slice(0, 10)
    )
);

// Filter eligible attendance
const eligibleRecords = records.filter(a => {
    const hasRecordedTime = [
        a.check_in,
        a.check_out,
        a.morning_in,
        a.morning_out,
        a.afternoon_in,
        a.afternoon_out,
        a.night_in,
        a.night_out
    ].some(value =>
        value !== null &&
        value !== undefined &&
        String(value).trim() !== ""
    );

    return hasRecordedTime;
});
  const rate=rateFor({HRPosition:employee.Position,employment_category:employee.employment_category});
  let basic=0,night=0,holiday=0,weekend=0,worked=0;
  const holidays=await HRHoliday.findAll({where:{holiday_date:{[Op.between]:[pay_period_start,pay_period_end]}}}); const holidayMap=new Map(holidays.map(h=>[h.holiday_date,h]));
  for(const a of eligibleRecords){const day=a.status==="Half Day"?0.5:1;worked+=day;basic+=rate*day;
    const nightPairs=[[a.night_in,a.night_out],[a.check_in,a.check_out]]; let nh=0; for(const [st,en] of nightPairs){if(st&&en){nh=nightHours(st,en);if(nh)break;}} night+=nh*110;
    const h=holidayMap.get(a.attendance_date); if(h?.holiday_type==="Regular Holiday")holiday+=1000; else if(h)holiday+=500;
    else {const dow=new Date(`${a.attendance_date}T00:00:00`).getDay();if(dow===0||dow===6)weekend+=500;}
  }
  const gross=basic+night+holiday+weekend;
  const periodDays=Math.round((new Date(`${pay_period_end}T00:00:00`)-new Date(`${pay_period_start}T00:00:00`))/86400000)+1;
  const statutory=statutoryDeductions(basic,gross,periodDays);
  const deductions=statutory.sss+statutory.philhealth+statutory.pagibig+statutory.withholding_tax;
  const existingPayroll = await PayrollRecord.findOne({
    where: {
        employee_id,
        pay_period_start,
        pay_period_end
    }
});

if (existingPayroll?.status === "Released") {
    return res.status(400).json({
        success: false,
        message: "Released payroll cannot be recomputed."
    });
}

const payrollData = {
    employee_id,
    pay_period_start,
    pay_period_end,
    basic_pay: +basic.toFixed(2),
    allowances: 0,
    night_differential: +night.toFixed(2),
    holiday_pay: +holiday.toFixed(2),
    weekend_pay: +weekend.toFixed(2),
    sss_deduction: statutory.sss,
    philhealth_deduction: statutory.philhealth,
    pagibig_deduction: statutory.pagibig,
    withholding_tax: statutory.withholding_tax,
    employer_contributions: statutory.employer,
    deductions: +deductions.toFixed(2),
    gross_pay: +gross.toFixed(2),
    net_pay: +(gross - deductions).toFixed(2),
    status: "Prepared",
       reference_code: existingPayroll?.reference_code ||
    "APX-" + Date.now() + "-" + Math.floor(Math.random() * 900 + 100)
};

let row;

if (existingPayroll) {
    await existingPayroll.update(payrollData);
    row = existingPayroll;
} else {
    row = await PayrollRecord.create(payrollData);
}
  await log(req,"Prepared","Payroll",row.id,`Payroll computed from ${worked} attendance day(s); net ₱${Number(row.net_pay).toFixed(2)}`);
  await notify("Payroll processed",`Payroll prepared for ${employee.first_name} ${employee.last_name}.` ,"success");
  await payrollSyncEvent("payroll.prepared",{payroll:row.toJSON(),attendance:eligibleRecords.map(x=>x.toJSON()),assigned_shifts:assigned.map(x=>x.toJSON())});
  res.status(201).json({...row.toJSON(),attendance_days:worked,excluded_unscheduled_attendance:records.length-eligibleRecords.length,salary_rate:rate});
});
export const releasePayslip = run(async (req,res) => {
  const row=await PayrollRecord.findByPk(req.params.id);if(!row)return res.status(404).json({error:"Payroll record not found"});
  await row.update({status:"Released"});await log(req,"Released","Payslip",row.id,`Payslip ${row.reference_code} released`);res.json(row);
});
export const reportSummary = run(async (req,res) => {
  const [employees,pendingLeaves,attendance,payroll]=await Promise.all([Employee.count({where:{archived:false}}),LeaveRequest.count({where:{status:"Pending"}}),Attendance.count(),PayrollRecord.count()]);
  res.json({employees,pendingLeaves,attendance,payroll});
});
export const exportEmployeesCsv = run(async (req,res) => {
  const rows=await Employee.findAll({where:{archived:false},include:includes,order:[["last_name","ASC"]]});
  const fields=["employee_code","first_name","last_name","email","phone","employment_status","employment_type","hire_date"];
  const q=v=>`"${String(v??"").replace(/"/g,'""')}"`;
  const csv=[fields.join(","),...rows.map(e=>[...fields.slice(0,5).map(k=>e[k]),e.employment_status,e.employment_type,e.hire_date].map(q).join(","))].join("\\r\\n");
  res.setHeader("Content-Type","text/csv; charset=utf-8");res.setHeader("Content-Disposition",'attachment; filename="apexstay-employees.csv"');res.send("\\uFEFF"+csv);
});

export const latestReleasedPayslip = run(async (req,res)=>{const row=await PayrollRecord.findOne({where:{status:"Released"},include:[{model:Employee,include:[Position]}],order:[["created_at","DESC"]]});if(!row)return res.status(404).json({error:"No released payslip found."});res.json(row);});


export const importAttendanceSheet = run(async (req, res) => {
    if (!req.file) {
        throw new Error("Choose an Excel attendance file (.xlsx or .xls).");
    }

    const wb = XLSX.read(req.file.buffer, {
        type: "buffer",
        cellDates: true
    });

    const sheet = wb.Sheets[wb.SheetNames[0]];
    const rows = XLSX.utils.sheet_to_json(sheet, { defval: "" });

    if (!rows.length) {
        throw new Error("The uploaded sheet has no attendance rows.");
    }

    const result = {
        total: rows.length,
        imported: 0,
        updated: 0,
        failed: []
    };

    const normalize = value =>
        String(value || "")
            .trim()
            .toLowerCase()
            .replace(/\s+/g, " ");

    const normalizeDate = value => {
        if (value instanceof Date) {
            return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
        }

        if (typeof value === "number") {
            const d = XLSX.SSF.parse_date_code(value);

            return d
                ? `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`
                : "";
        }

        const text = String(value || "").trim();

        if (/^\d{4}-\d{2}-\d{2}$/.test(text)) {
            return text;
        }

        const d = new Date(text);

        if (Number.isNaN(d.getTime())) return "";

        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };

    const normalizeTime = value => {
        if (value === "" || value === null || value === undefined) {
            return null;
        }

        if (value instanceof Date) {
            return `${String(value.getHours()).padStart(2, "0")}:${String(value.getMinutes()).padStart(2, "0")}`;
        }

        if (typeof value === "number") {
            const mins = Math.round(value * 1440);

            return `${String(Math.floor(mins / 60) % 24).padStart(2, "0")}:${String(mins % 60).padStart(2, "0")}`;
        }

        return String(value).trim().slice(0, 5) || null;
    };

    const employees = await Employee.findAll({
        where: { archived: false }
    });

    const byCode = new Map();
    const byEmail = new Map();
    const byId = new Map();
    const byName = new Map();

    for (const emp of employees) {
        byCode.set(normalize(emp.employee_code), emp);
        byEmail.set(normalize(emp.email), emp);
        byId.set(String(emp.id), emp);

        const fullName = normalize(
            `${emp.first_name} ${emp.last_name}`
        );

        if (!byName.has(fullName)) {
            byName.set(fullName, []);
        }

        byName.get(fullName).push(emp);
    }

    for (let i = 0; i < rows.length; i++) {
        const r = rows[i];

        try {
            const code = normalize(
                r.employee_code || r.EmployeeCode
            );

            const email = normalize(
                r.email || r.Email
            );

            const name = normalize(
                r.employee_name ||
                r["Employee Name"] ||
                r.name
            );

            const id = String(
                r.employee_id || ""
            ).trim();

            let emp = null;

            if (code) emp = byCode.get(code);
            if (!emp && email) emp = byEmail.get(email);
            if (!emp && id) emp = byId.get(id);

            if (!emp && name) {
                const matches = byName.get(name) || [];

                if (matches.length > 1) {
                    throw new Error(
                        `Duplicate employee name "${name}". Use employee_code instead.`
                    );
                }

                emp = matches[0] || null;
            }

            if (!emp) {
                throw new Error(
                    `Employee "${name || code || email || id}" not found. Check the employee name in MySQL.`
                );
            }

            const date = normalizeDate(
                r.attendance_date || r.date || r.Date
            );

            if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
                throw new Error("Invalid attendance date.");
            }

            const leave = await LeaveRequest.findOne({
                where: {
                    employee_id: emp.id,
                    status: "Approved",
                    start_date: { [Op.lte]: date },
                    end_date: { [Op.gte]: date }
                }
            });

            const data = {
                employee_id: emp.id,
                attendance_date: date,

                check_in: normalizeTime(r.check_in || r.time_in),
                check_out: normalizeTime(r.check_out || r.time_out),

                morning_in: normalizeTime(r.morning_in),
                morning_out: normalizeTime(r.morning_out),

                afternoon_in: normalizeTime(r.afternoon_in),
                afternoon_out: normalizeTime(r.afternoon_out),

                night_in: normalizeTime(r.night_in),
                night_out: normalizeTime(r.night_out),

                lunch_break_minutes: Number(r.lunch_break_minutes) || 0,
                dinner_break_minutes: Number(r.dinner_break_minutes) || 0,
                break_minutes: Number(r.break_minutes) || 0,

                status: r.status || "Present",
                notes: r.notes || "Imported from Excel"
            };

            if (leave) {
                data.check_in = null;
                data.check_out = null;
                data.morning_in = null;
                data.morning_out = null;
                data.afternoon_in = null;
                data.afternoon_out = null;
                data.night_in = null;
                data.night_out = null;

                data.lunch_break_minutes = 0;
                data.dinner_break_minutes = 0;
                data.break_minutes = 0;

                data.status = "On Leave";
                data.notes = "Approved leave";
            }

            const [record, created] =
                await Attendance.findOrCreate({
                    where: {
                        employee_id: emp.id,
                        attendance_date: date
                    },
                    defaults: data
                });

            if (!created) {
                await record.update(data);
            }

            if (created) {
                result.imported++;
            } else {
                result.updated++;
            }

            await payrollSyncEvent(
                "attendance.imported",
                record.toJSON()
            );

        } catch (error) {
            result.failed.push({
                row: i + 2,
                error: error.message
            });
        }
    }

    await log(
        req,
        "Imported",
        "Attendance Sheet",
        null,
        `Imported ${result.imported}; updated ${result.updated}; failed ${result.failed.length}`
    );

    await notify(
        "Attendance import completed",
        `${result.imported} added, ${result.updated} updated, ${result.failed.length} failed.`,
        result.failed.length ? "warning" : "success"
    );

    res.json(result);
});


export const generateDailyAttendance = run(async(req,res)=>{
  const date=req.query.date||new Date().toISOString().slice(0,10);
  const staff=await Employee.findAll({where:{archived:false,employment_status:{[Op.ne]:"Inactive"}}});
  let created=0, existing=0;
  for(const emp of staff){
    const leave=await LeaveRequest.findOne({where:{employee_id:emp.id,status:"Approved",start_date:{[Op.lte]:date},end_date:{[Op.gte]:date}}});
    // Read first so repeated daily-generation requests never attempt a duplicate insert.
    let row=await Attendance.findOne({where:{employee_id:emp.id,attendance_date:date}});
    if(!row){
      try {
        row=await Attendance.create({employee_id:emp.id,attendance_date:date,status:leave?"On Leave":"Absent",notes:leave?"Approved leave":"Auto-generated daily attendance"});
        created++;
      } catch(error) {
        if(error.name!=="SequelizeUniqueConstraintError") throw error;
        row=await Attendance.findOne({where:{employee_id:emp.id,attendance_date:date}});
        if(!row) throw error;
        existing++;
      }
    } else {
      existing++;
      if(leave && row.status!=="On Leave") await row.update({status:"On Leave",notes:"Approved leave"});
    }
    if(leave&&emp.employment_status!=="On Leave")await emp.update({employment_status:"On Leave"});
    if(!leave&&emp.employment_status==="On Leave")await emp.update({employment_status:"Active"});
  }
  res.json({date,total:staff.length,created,existing});
})




export const updateAttendance = run(async(req,res)=>{const row=await Attendance.findByPk(req.params.id);if(!row)return res.status(404).json({error:"Attendance record not found"});const data={...req.body};delete data.employee_id;delete data.attendance_date;await row.update(data);await log(req,"Updated","Attendance",row.id,"Attendance record updated");await notify("Attendance updated",`Attendance record for ${row.attendance_date} was updated.` ,"success");await payrollSyncEvent("attendance.updated",row.toJSON());res.json(row);});
export const deleteAttendance = run(async(req,res)=>{const row=await Attendance.findByPk(req.params.id);if(!row)return res.status(404).json({error:"Attendance record not found"});const data=row.toJSON();await row.destroy();await log(req,"Deleted","Attendance",data.id,"Attendance record deleted");await notify("Attendance deleted","An attendance record was deleted.","warning");await payrollSyncEvent("attendance.deleted",data);res.json({message:"Attendance record deleted"});});
export const holidays = run(async(req,res)=>res.json(await paged(HRHoliday,req,{order:[["holiday_date","ASC"]]})));
export const createHoliday = run(async(req,res)=>{const {holiday_date,name,holiday_type="Regular Holiday"}=req.body;if(!holiday_date||!name)throw new Error("Holiday date and name are required.");const h=await HRHoliday.create({holiday_date,name,holiday_type});await log(req,"Created","Holiday",h.id,`${name} added to holiday calendar`);await notify("Holiday added",`${name} (${holiday_date}) was added to the calendar.`,"success");res.status(201).json(h);});
export const updateHoliday = run(async(req,res)=>{const h=await HRHoliday.findByPk(req.params.id);if(!h)return res.status(404).json({error:"Holiday not found"});await h.update(req.body);await log(req,"Updated","Holiday",h.id,`${h.name} updated`);res.json(h);});
export const deleteHoliday = run(async(req,res)=>{const h=await HRHoliday.findByPk(req.params.id);if(!h)return res.status(404).json({error:"Holiday not found"});await h.destroy();await log(req,"Deleted","Holiday",h.id,`${h.name} deleted`);res.json({message:"Holiday deleted"});});
