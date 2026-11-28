import crypto from "node:crypto";
import { SyncedEmployee } from "../models/index.js";

export const receiveHREvent = async (req, res) => {
    try {
        // 1. Verify shared API token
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

        // 2. Read incoming HR event
        const { event, payload } = req.body || {};

        if (!event || !payload || typeof payload !== "object") {
            return res.status(400).json({
                success: false,
                message: "Invalid event or payload."
            });
        }

        // 3. Process employee events
        const employeeEvents = [
            "employee.created",
            "employee.updated",
            "employee.archived",
            "employee.restored"
        ];

        if (employeeEvents.includes(event)) {
            const employeeId = Number(payload.id);

            if (
                !Number.isInteger(employeeId) ||
                employeeId <= 0 ||
                !payload.first_name ||
                !payload.last_name
            ) {
                return res.status(400).json({
                    success: false,
                    message: "Employee ID, first name, and last name are required."
                });
            }

            const employeeData = {
    employee_id: employeeId,
    employee_code: payload.employee_code || null,
    first_name: payload.first_name,
    last_name: payload.last_name,
    email: payload.email || null,
    phone: payload.phone || null,
    department_id: payload.department_id || null,
    position_id: payload.position_id || null,
    daily_rate: Number(payload.daily_rate || 0),
    employment_status: payload.employment_status || null,
    employment_type: payload.employment_type || null,
    employment_category: payload.employment_category || null,
    hire_date: payload.hire_date || null,
    archived: event === "employee.archived"
        ? true
        : event === "employee.restored"
            ? false
            : Boolean(payload.archived)
};

            const existing = await SyncedEmployee.findOne({
                where: { employee_id: employeeId }
            });

            if (existing) {
                await existing.update(employeeData);
            } else {
                await SyncedEmployee.create(employeeData);
            }

            return res.status(200).json({
                success: true,
                message: "Employee synchronized successfully.",
                employee_id: employeeId
            });
        }

        // 4. Other events will be implemented in the next steps
        console.log("HR event received:", event);

        return res.status(200).json({
            success: true,
            message: "Event received. No handler is configured yet.",
            event
        });

    } catch (error) {
        console.error("HR integration error:", error);

        return res.status(500).json({
            success: false,
            message: "Failed to process HR event."
        });
    }
};