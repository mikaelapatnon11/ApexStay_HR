import "dotenv/config";
import { Sequelize } from "sequelize";
import bcrypt from "bcryptjs";
import { sequelize } from "./models/db.js";
import { User } from "./models/userModel.js";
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
} from "./models/hrModel.js";
const dbName=process.env.DB_NAME||"apexstay_erp";
const dbUser=process.env.DB_USER||"root";
const dbPassword=process.env.DB_PASSWORD || "";
const dbHost=process.env.DB_HOST||"localhost";
const dbPort=Number(process.env.DB_PORT||3306);
const root=new Sequelize(`mysql://${encodeURIComponent(dbUser)}:${encodeURIComponent(dbPassword)}@${dbHost}:${dbPort}/`,{dialect:"mysql",logging:false});
try {
  await root.query(`CREATE DATABASE IF NOT EXISTS \`${dbName.replace(/`/g,"")}\``);
  await sequelize.authenticate();
  // Non-destructive migration: create missing tables and add only missing columns.
  const models = [
    User,
    Department,
    Position,
    Employee,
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
];
  const qi = sequelize.getQueryInterface();
  for (const model of models) {
    await model.sync();
    const table = model.getTableName();
    const existing = await qi.describeTable(table);
    for (const [attributeName, attribute] of Object.entries(model.rawAttributes)) {
      const column = attribute.field || attributeName;
      if (!existing[column]) {
        const definition = { ...attribute, allowNull: true };
        delete definition.primaryKey;
        delete definition.autoIncrement;
        await qi.addColumn(table, column, definition);
        console.log(`Added ${table}.${column}`);
      }
    }
  }
  // Repair legacy attendance uniqueness: older databases may have a UNIQUE(employee_id)
  // index using the old composite index name. Attendance must be unique per employee AND date.
  const attendanceIndexes = await qi.showIndex("hr_attendance");
  for (const index of attendanceIndexes) {
    const fields = (index.fields || []).map(field => field.attribute || field.name);
    if (index.unique && fields.length === 1 && fields[0] === "employee_id") {
      await qi.removeIndex("hr_attendance", index.name);
      console.log(`Removed incorrect attendance unique index: ${index.name}`);
    }
  }
  const refreshedAttendanceIndexes = await qi.showIndex("hr_attendance");
  const hasEmployeeDateUnique = refreshedAttendanceIndexes.some(index => {
    const fields = (index.fields || []).map(field => field.attribute || field.name);
    return index.unique && fields.length === 2 && fields[0] === "employee_id" && fields[1] === "attendance_date";
  });
  if (!hasEmployeeDateUnique) {
    await qi.addIndex("hr_attendance", ["employee_id", "attendance_date"], {
      name: "uq_hr_attendance_employee_date", unique: true
    });
    console.log("Created attendance unique index on employee_id + attendance_date");
  }

  const rates = {
    "Kiosk Operator":755, "Reservation Agent":850, "HR Admin":850,
    "Event Coordinator":950, "Housekeeping Supervisor":960,
    "Inventory Manager":1200, "HR Manager":2300
  };
  for (const [title, daily_rate] of Object.entries(rates)) {
    const [position] = await Position.findOrCreate({ where: { title }, defaults: { title, daily_rate } });
    if (!Number(position.daily_rate)) await position.update({ daily_rate });
  }

  await ShiftTemplate.bulkCreate([
    {
      shift_code: "AM",
      shift_start: "06:00",
      shift_end: "15:00",
      crosses_midnight: false,
      max_employees: 2
    },
    {
      shift_code: "PM",
      shift_start: "14:00",
      shift_end: "23:00",
      crosses_midnight: false,
      max_employees: 2
    },
    {
      shift_code: "NA",
      shift_start: "22:00",
      shift_end: "07:00",
      crosses_midnight: true,
      max_employees: 2
    },
    {
      shift_code: "MID",
      shift_start: "10:00",
      shift_end: "19:00",
      crosses_midnight: false,
      max_employees: 2
    }
  ], {
    ignoreDuplicates: true
  });
  console.log("Database tables are ready. Open /register to create the first administrator account.");
  console.log(`HR module migration completed for database: ${dbName}`);
} catch(e) {
  console.error("Migration failed:",e);
  process.exitCode=1;
} finally {
  await sequelize.close();
  await root.close();
}
