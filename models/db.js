import "dotenv/config";
import { Sequelize } from "sequelize";

export const databaseName = process.env.DB_NAME || "apexstay_hr";
export const databaseUser = process.env.DB_USER || "apexstay_dev";
export const databasePassword = process.env.DB_PASSWORD || "00700";
export const databaseHost = process.env.DB_HOST || "127.0.0.1";
export const databasePort = Number(process.env.DB_PORT || 3306);

// This module owns only its assigned database. Cross-module records are linked
// by stable IDs and authenticated REST APIs, not cross-database SQL joins.
export const sequelize = new Sequelize(
  databaseName,
  databaseUser,
  databasePassword,
  {
    host: databaseHost,
    port: databasePort,
    dialect: "mysql",
    logging: process.env.DB_LOGGING === "true" ? console.log : false,
    define: { charset: "utf8mb4", collate: "utf8mb4_unicode_ci" },
    pool: { max: 5, min: 0, acquire: 30000, idle: 10000 }
  }
);