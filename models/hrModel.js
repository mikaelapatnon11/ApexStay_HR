
import { DataTypes } from "sequelize";
import { sequelize } from "./db.js";

// ==============================
// DEPARTMENT
// ==============================
export const Department = sequelize.define("HRDepartment", {
    name: {
        type: DataTypes.STRING(100),
        allowNull: false,
        unique: true
    },
    description: {
        type: DataTypes.STRING(500),
        allowNull: true
    }
}, {
    tableName: "hr_departments",
    underscored: true
});

// ==============================
// POSITION
// ==============================
export const Position = sequelize.define("HRPosition", {
    title: {
        type: DataTypes.STRING(100),
        allowNull: false
    },
    daily_rate: {
        type: DataTypes.DECIMAL(10, 2),
        allowNull: false,
        defaultValue: 0
    },
    department_id: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    description: {
        type: DataTypes.STRING(500),
        allowNull: true
    }
}, {
    tableName: "hr_positions",
    underscored: true
});

// ==============================
// EMPLOYEE
// ==============================
export const Employee = sequelize.define("Employee", {
    employee_code: {
        type: DataTypes.STRING(30),
        allowNull: false,
        unique: true
    },
    first_name: {
        type: DataTypes.STRING(80),
        allowNull: false
    },
    last_name: {
        type: DataTypes.STRING(80),
        allowNull: false
    },
    email: {
        type: DataTypes.STRING(150),
        allowNull: false,
        unique: true
    },
    phone: {
        type: DataTypes.STRING(40),
        allowNull: true
    },
    address: {
        type: DataTypes.STRING(255),
        allowNull: true
    },
    department_id: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    position_id: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    employment_status: {
        type: DataTypes.ENUM("Active", "Inactive", "On Leave"),
        allowNull: false,
        defaultValue: "Active"
    },
    employment_type: {
        type: DataTypes.ENUM("Full-time", "Part-time", "Contract"),
        allowNull: false,
        defaultValue: "Full-time"
    },
    employment_category: {
        type: DataTypes.ENUM("Regular", "Assistant", "New Hire"),
        allowNull: false,
        defaultValue: "Regular"
    },
    hire_date: {
        type: DataTypes.DATEONLY,
        allowNull: true
    },
    reporting_manager: {
        type: DataTypes.STRING(120),
        allowNull: true
    },
    emergency_contact_name: {
        type: DataTypes.STRING(120),
        allowNull: true
    },
    emergency_contact_phone: {
        type: DataTypes.STRING(40),
        allowNull: true
    },
    archived: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    }
}, {
    tableName: "hr_employees",
    underscored: true
});

// ==============================
// SHIFT TEMPLATE
// ==============================
export const ShiftTemplate = sequelize.define("HRShiftTemplate", {
    shift_code: {
        type: DataTypes.STRING(10),
        allowNull: false,
        unique: true
    },
    shift_start: {
        type: DataTypes.STRING(10),
        allowNull: false
    },
    shift_end: {
        type: DataTypes.STRING(10),
        allowNull: false
    },
    crosses_midnight: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    },
    max_employees: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 2,
        validate: {
            min: 1,
            max: 2
        }
    }
}, {
    tableName: "hr_shift_templates",
    underscored: true
});

// ==============================
// EMPLOYEE SCHEDULE
// ==============================
export const EmployeeSchedule = sequelize.define("EmployeeSchedule", {
    employee_id: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    work_date: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    shift_start: {
        type: DataTypes.STRING(10),
        allowNull: false
    },
    shift_end: {
        type: DataTypes.STRING(10),
        allowNull: false
    },
    shift_type: {
        type: DataTypes.STRING(30),
        allowNull: false,
        defaultValue: "Morning"
    },
    break_minutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 60
    },
    lunch_break_minutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    dinner_break_minutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    notes: {
        type: DataTypes.STRING(255),
        allowNull: true
    }
}, {
    tableName: "hr_employee_schedules",
    underscored: true

});

// ==============================
// WEEKLY ROSTER PATTERN
// ==============================
export const RosterPattern = sequelize.define("RosterPattern", {
    employee_id: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    day_of_week: {
        type: DataTypes.INTEGER,
        allowNull: false,
        validate: {
            min: 0,
            max: 6
        }
    },
    shift_code: {
        type: DataTypes.STRING(10),
        allowNull: false,
        defaultValue: "OFF"
    },
    rotation_group: {
        type: DataTypes.STRING(50),
        allowNull: false
    },
    is_active: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true
    }
}, {
    tableName: "hr_roster_patterns",
    underscored: true,
    indexes: [
        {
            unique: true,
            fields: ["employee_id", "day_of_week"]
        }
    ]
});

// ==============================
// HR ACTIVITY
// ==============================
export const HRActivity = sequelize.define("HRActivity", {
    actor_id: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    actor_name: {
        type: DataTypes.STRING(120),
        allowNull: true
    },
    action: {
        type: DataTypes.STRING(60),
        allowNull: false
    },
    entity_type: {
        type: DataTypes.STRING(60),
        allowNull: false
    },
    entity_id: {
        type: DataTypes.INTEGER,
        allowNull: true
    },
    details: {
        type: DataTypes.STRING(500),
        allowNull: true
    }
}, {
    tableName: "hr_activity_logs",
    underscored: true
});

// ==============================
// PAYROLL HANDOFF
// ==============================
export const PayrollHandoff = sequelize.define("PayrollHandoff", {
    reference_code: {
        type: DataTypes.STRING(40),
        allowNull: false,
        unique: true
    },
    employee_count: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    employee_ids: {
        type: DataTypes.JSON,
        allowNull: false
    },
    payload: {
        type: DataTypes.JSON,
        allowNull: false
    },
    status: {
        type: DataTypes.STRING(30),
        allowNull: false,
        defaultValue: "Ready for Payroll"
    },
    created_by: {
        type: DataTypes.STRING(120),
        allowNull: true
    }
}, {
    tableName: "hr_payroll_handoffs",
    underscored: true
});

// ==============================
// HR NOTIFICATION
// ==============================
export const HRNotification = sequelize.define("HRNotification", {
    title: {
        type: DataTypes.STRING(150),
        allowNull: false
    },
    message: {
        type: DataTypes.STRING(500),
        allowNull: false
    },
    type: {
        type: DataTypes.STRING(20),
        allowNull: false,
        defaultValue: "info"
    },
    is_read: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false
    }
}, {
    tableName: "hr_notifications",
    underscored: true
});

// ==============================
// LEAVE REQUEST
// ==============================
export const LeaveRequest = sequelize.define("HRLeaveRequest", {
    employee_id: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    leave_type: {
        type: DataTypes.STRING(60),
        allowNull: false
    },
    start_date: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    end_date: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    days: {
        type: DataTypes.DECIMAL(6, 2),
        allowNull: false,
        defaultValue: 1
    },
    reason: {
        type: DataTypes.STRING(1000),
        allowNull: false
    },
    status: {
    type: DataTypes.ENUM(
        "Pending",
        "Approved",
        "Rejected",
        "Cancelled"
    ),
    allowNull: false,
    defaultValue: "Pending"
},
    reviewed_by: {
        type: DataTypes.STRING(120),
        allowNull: true
    },
    review_note: {
        type: DataTypes.STRING(500),
        allowNull: true
    }
}, {
    tableName: "hr_leave_requests",
    underscored: true
});

// ==============================
// ATTENDANCE
// ==============================
export const Attendance = sequelize.define("HRAttendance", {
    employee_id: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    attendance_date: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    check_in: {
        type: DataTypes.STRING(10),
        allowNull: true
    },
    check_out: {
        type: DataTypes.STRING(10),
        allowNull: true
    },
    morning_in: {
        type: DataTypes.STRING(10),
        allowNull: true
    },
    morning_out: {
        type: DataTypes.STRING(10),
        allowNull: true
    },
    afternoon_in: {
        type: DataTypes.STRING(10),
        allowNull: true
    },
    afternoon_out: {
        type: DataTypes.STRING(10),
        allowNull: true
    },
    night_in: {
        type: DataTypes.STRING(10),
        allowNull: true
    },
    night_out: {
        type: DataTypes.STRING(10),
        allowNull: true
    },
    lunch_break_minutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    dinner_break_minutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    break_minutes: {
        type: DataTypes.INTEGER,
        allowNull: false,
        defaultValue: 0
    },
    status: {
        type: DataTypes.ENUM("Present", "Late", "Absent", "Half Day", "On Leave"),
        allowNull: false,
        defaultValue: "Present"
    },
    notes: {
        type: DataTypes.STRING(500),
        allowNull: true
    }
}, {
    tableName: "hr_attendance",
    underscored: true,
    indexes: [{
        unique: true,
        fields: ["employee_id", "attendance_date"]
    }]
});

// ==============================
// PAYROLL RECORD
// ==============================
export const PayrollRecord = sequelize.define("HRPayrollRecord", {
    employee_id: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    pay_period_start: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    pay_period_end: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    basic_pay: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0
    },
    allowances: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0
    },
    night_differential: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0
    },
    holiday_pay: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0
    },
    weekend_pay: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0
    },
    overtime_pay: {
    type: DataTypes.DECIMAL(12, 2),
    allowNull: false,
    defaultValue: 0
    },
    sss_deduction: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0
    },
    philhealth_deduction: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0
    },
    pagibig_deduction: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0
    },
    withholding_tax: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0
    },
    employer_contributions: {
        type: DataTypes.JSON,
        allowNull: true
    },
    deductions: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0
    },
    gross_pay: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0
    },
    net_pay: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
        defaultValue: 0
    },
    status: {
        type: DataTypes.ENUM("Draft", "Prepared", "Released"),
        allowNull: false,
        defaultValue: "Draft"
    },
    reference_code: {
        type: DataTypes.STRING(50),
        allowNull: false,
        unique: true
    }
}, {
    tableName: "hr_payroll_records",
    underscored: true
});

// ==============================
// HOLIDAYS
// ==============================
export const HRHoliday = sequelize.define("HRHoliday", {
    holiday_date: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        unique: true
    },
    name: {
        type: DataTypes.STRING(150),
        allowNull: false
    },
    holiday_type: {
        type: DataTypes.STRING(40),
        allowNull: false,
        defaultValue: "Regular Holiday"
    }
}, {
    tableName: "hr_holidays",
    underscored: true
});

// ==============================
// ASSOCIATIONS
// ==============================

// Department <-> Employee
Department.hasMany(Employee, {
    foreignKey: "department_id",
    as: "Employees"
});

Employee.belongsTo(Department, {
    foreignKey: "department_id",
    as: "Department"
});

// Department <-> Position
Department.hasMany(Position, {
    foreignKey: "department_id",
    as: "Positions"
});

Position.belongsTo(Department, {
    foreignKey: "department_id",
    as: "Department"
});

// Position <-> Employee
Position.hasMany(Employee, {
    foreignKey: "position_id",
    as: "Employees"
});

Employee.belongsTo(Position, {
    foreignKey: "position_id",
    as: "Position"
});

// Employee <-> Schedule
Employee.hasMany(EmployeeSchedule, {
    foreignKey: "employee_id",
    as: "Schedules",
    onDelete: "CASCADE"
});

// Employee <-> Roster Pattern
Employee.hasMany(RosterPattern, {
    foreignKey: "employee_id",
    as: "RosterPatterns",
    onDelete: "CASCADE"
});

RosterPattern.belongsTo(Employee, {
    foreignKey: "employee_id",
    as: "Employee"
});

EmployeeSchedule.belongsTo(Employee, {
    foreignKey: "employee_id",
    as: "Employee"
});

// Employee <-> Leave Request
Employee.hasMany(LeaveRequest, {
    foreignKey: "employee_id",
    as: "LeaveRequests"
});

LeaveRequest.belongsTo(Employee, {
    foreignKey: "employee_id",
    as: "Employee"
});

// Employee <-> Attendance
Employee.hasMany(Attendance, {
    foreignKey: "employee_id",
    as: "Attendances"
});

Attendance.belongsTo(Employee, {
    foreignKey: "employee_id",
    as: "Employee"
});

// Employee <-> Payroll
Employee.hasMany(PayrollRecord, {
    foreignKey: "employee_id",
    as: "PayrollRecords"
});

PayrollRecord.belongsTo(Employee, {
    foreignKey: "employee_id",
    as: "Employee"
});

// ==============================
// APPROVED OVERTIME RECORD
// ==============================

export const OvertimeRecord = sequelize.define("HROvertimeRecord", {
    overtime_request_id: {
        type: DataTypes.INTEGER,
        allowNull: false,
        unique: true
    },
    employee_id: {
        type: DataTypes.INTEGER,
        allowNull: false
    },
    employee_name: {
        type: DataTypes.STRING(150),
        allowNull: false
    },
    work_date: {
        type: DataTypes.DATEONLY,
        allowNull: false
    },
    approved_hours: {
        type: DataTypes.DECIMAL(8, 2),
        allowNull: false,
        defaultValue: 0
    },
    approved_by: {
        type: DataTypes.STRING(120),
        allowNull: true
    },
    decision_note: {
        type: DataTypes.STRING(500),
        allowNull: true
    },
    source: {
        type: DataTypes.STRING(50),
        allowNull: false,
        defaultValue: "ApexStay Timekeeping"
    }
}, {
    tableName: "hr_overtime_records",
    underscored: true
});

OvertimeRecord.belongsTo(Employee, {
    foreignKey: "employee_id",
    as: "Employee"
});

Employee.hasMany(OvertimeRecord, {
    foreignKey: "employee_id",
    as: "OvertimeRecords"
});
