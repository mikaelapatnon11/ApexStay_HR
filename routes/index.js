import express from "express";
import multer from "multer";

import {
    loginPage,
    loginUser,
    logoutUser,
    registerPage,
    registerUser
} from "../controllers/authController.js";

import * as hr from "../controllers/hrController.js";
import {
    requireLogin,
    requireHRManager
} from "../middleware/hrAuth.js";

import { moduleLogin } from "../controllers/moduleAuth.js";

const router = express.Router();

const attendanceUpload = multer({
    storage: multer.memoryStorage(),
    limits: {
        fileSize: 5 * 1024 * 1024
    },
    fileFilter: (req, file, cb) => {
        const ok = /\.(xlsx|xls)$/i.test(file.originalname);

        cb(
            ok ? null : new Error("Only .xlsx and .xls files are allowed."),
            ok
        );
    }
});

// AUTHENTICATION
router.get("/", (req, res) => {
    if (!req.session?.user) {
        return res.redirect("/login");
    }

    return res.redirect("/dashboard");
});

router.get("/login", loginPage);
router.post("/login", loginUser);

router.get("/register", registerPage);
router.post("/register", registerUser);

router.get("/logout", logoutUser);

router.post("/api/auth/login", moduleLogin);

router.get("/api/auth/me", (req, res) => {
    res.json({
        user: req.session?.user || null
    });
});

// Receive approved overtime from Timekeeping
router.post(
    "/api/integrations/timekeeping/events",
    hr.receiveApprovedOvertime
);

// REQUIRE LOGIN FOR API
router.use("/api", (req, res, next) => {
    if (req.path === "/auth/me") {
        return next();
    }

    requireLogin(req, res, next);
});


// HR ADMIN DASHBOARD
router.get(
    "/dashboard",
    requireHRManager,
    hr.dashboard
);

// HR ADMIN STATISTICS
router.get("/api/stats", requireHRManager, hr.stats);

// EMPLOYEE MANAGEMENT
router.get("/api/employees", requireHRManager, hr.employees);
router.get("/api/employees/:id", requireHRManager, hr.employee);

router.post("/api/employees", requireHRManager, hr.createEmployee);
router.put("/api/employees/:id", requireHRManager, hr.updateEmployee);

router.patch(
    "/api/employees/:id/archive",
    requireHRManager,
    hr.archiveEmployee
);

router.patch(
    "/api/employees/:id/restore",
    requireHRManager,
    hr.restoreEmployee
);

// DEPARTMENTS
router.get("/api/departments", requireHRManager, hr.departments);
router.post("/api/departments", requireHRManager, hr.createDepartment);
router.put("/api/departments/:id", requireHRManager, hr.updateDepartment);
router.delete("/api/departments/:id", requireHRManager, hr.deleteDepartment);

// POSITIONS
router.get("/api/positions", requireHRManager, hr.positions);
router.post("/api/positions", requireHRManager, hr.createPosition);
router.put("/api/positions/:id", requireHRManager, hr.updatePosition);
router.delete("/api/positions/:id", requireHRManager, hr.deletePosition);

// SCHEDULES
router.get("/api/schedules", requireHRManager, hr.schedules);
router.post("/api/schedules", requireHRManager, hr.createSchedule);
router.put("/api/schedules/:id", requireHRManager, hr.updateSchedule);
router.delete("/api/schedules/:id", requireHRManager, hr.deleteSchedule);

// ACTIVITIES AND NOTIFICATIONS
router.get("/api/activities", requireHRManager, hr.activities);
router.get("/api/notifications", requireHRManager, hr.notifications);

router.patch(
    "/api/notifications/:id/read",
    requireHRManager,
    hr.markNotificationRead
);

// LEAVE REQUESTS
router.get("/api/leave", hr.leaveRequests);
router.post("/api/leave", hr.createLeaveRequest);

router.patch(
    "/api/leave/:id/review",
    requireHRManager,
    hr.reviewLeaveRequest
);

// ATTENDANCE
router.get("/api/attendance", hr.attendanceRecords);

router.get(
    "/api/attendance/generate",
    requireHRManager,
    hr.generateDailyAttendance
);

router.post(
    "/api/attendance/import",
    requireHRManager,
    attendanceUpload.single("attendance_file"),
    hr.importAttendanceSheet
);

router.post("/api/attendance", requireHRManager, hr.saveAttendance);
router.put("/api/attendance/:id", requireHRManager, hr.updateAttendance);
router.delete("/api/attendance/:id", requireHRManager, hr.deleteAttendance);

// HOLIDAYS
router.get("/api/holidays", requireHRManager, hr.holidays);
router.post("/api/holidays", requireHRManager, hr.createHoliday);
router.put("/api/holidays/:id", requireHRManager, hr.updateHoliday);
router.delete("/api/holidays/:id", requireHRManager, hr.deleteHoliday);

// PAYROLL
router.get("/api/payroll/handoffs", requireHRManager, hr.payrollHandoffs);

router.get(
    "/api/payroll/handoffs/:reference_code",
    requireHRManager,
    hr.payrollHandoff
);

router.get("/api/payroll/records", requireHRManager, hr.payrollRecords);

router.get(
    "/api/payroll/latest-released",
    requireHRManager,
    hr.latestReleasedPayslip
);

router.post("/api/payroll/records", requireHRManager, hr.preparePayroll);

router.patch(
    "/api/payroll/records/:id/release",
    requireHRManager,
    hr.releasePayslip
);

router.post("/api/payroll/share", requireHRManager, hr.payrollShare);

// REPORTS
router.get("/api/reports/summary", requireHRManager, hr.reportSummary);

router.get(
    "/api/export/employees.csv",
    requireHRManager,
    hr.exportEmployeesCsv
);

// STAFF ACCOUNTS AND ROLES
router.get("/api/users", requireHRManager, hr.users);
router.post("/api/users", requireHRManager, hr.createUser);
router.put("/api/users/:id", requireHRManager, hr.updateUser);

// SHIFT TEMPLATES
router.get(
    "/api/shift-templates",
    requireHRManager,
    hr.shiftTemplates
);

router.put(
    "/api/shift-templates/:shift_code/capacity",
    requireHRManager,
    hr.updateShiftCapacity
);

router.get(
    "/api/roster-patterns",
    requireHRManager,
    hr.rosterPatterns
);

// ROSTER PATTERNS
router.post(
    "/api/roster-patterns",
    requireHRManager,
    hr.saveRosterPattern
);

router.post(
    "/api/roster/generate",
    requireHRManager,
    hr.generateWeeklyRoster
);

export default router;
