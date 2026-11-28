import { DataTypes } from "sequelize";
import { sequelize } from "./db.js";

export const User = sequelize.define("User", {
  name: { type: DataTypes.STRING(120), allowNull: false },
  email: { type: DataTypes.STRING(150), allowNull: false, unique: true },
  employee_code: { type: DataTypes.STRING(40), allowNull: true },
  hotel_workspace: { type: DataTypes.STRING(120), allowNull: true },
  job_title: { type: DataTypes.STRING(120), allowNull: true },
  password: { type: DataTypes.STRING(255), allowNull: false },
  role: {
    type: DataTypes.STRING(40),
    allowNull: false,
    defaultValue: "staff",
    validate: { isIn: [["admin", "hr_manager", "staff", "supervisor"]] }
  },
  account_status: { type: DataTypes.STRING(20), allowNull: false, defaultValue: "Active" }
}, { tableName: "Users", timestamps: true });

export { sequelize };
