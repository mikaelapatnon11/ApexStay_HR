import bcrypt from "bcryptjs";
import crypto from "node:crypto";

import { User } from "../models/userModel.js";
import { HRActivity } from "../models/hrModel.js";

export const moduleLogin = async (req, res) => {
  try {
    const email = (req.body.email || "").trim().toLowerCase();
    const password = req.body.password || "";

    if (!email || !password) {
      return res.status(400).json({
        success: false,
        message: "Email and password are required."
      });
    }

    const user = await User.findOne({
      where: {
        email,
        account_status: "Active"
      }
    });

    if (!user || !(await bcrypt.compare(password, user.password))) {
      return res.status(401).json({
        success: false,
        message: "Invalid email or password."
      });
    }

    const secret = process.env.AUTH_TOKEN_SECRET;

    if (!secret || secret.length < 32) {
      console.error("AUTH_TOKEN_SECRET is missing or too short.");

      return res.status(500).json({
        success: false,
        message: "Module authentication is not configured."
      });
    }

    const encode = (data) =>
      Buffer.from(JSON.stringify(data)).toString("base64url");

    const now = Math.floor(Date.now() / 1000);

    const header = encode({
      alg: "HS256",
      typ: "JWT"
    });

    const payload = encode({
      iss: process.env.AUTH_ISSUER || "apexstay-hr",
      aud: process.env.AUTH_AUDIENCE || "apexstay-erp",
      sub: String(user.id),
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      iat: now,
      exp: now + 28800
    });

    const unsignedToken = header + "." + payload;

    const signature = crypto
      .createHmac("sha256", secret)
      .update(unsignedToken)
      .digest("base64url");

    const token = unsignedToken + "." + signature;

    await HRActivity.create({
      actor_id: user.id,
      actor_name: user.name,
      action: "ERP Module Login",
      entity_type: "Authentication",
      details: user.name + " signed in through an ERP module"
    });

    return res.json({
      success: true,
      message: "Login successful.",
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role
      }
    });

  } catch (error) {
    console.error("Module login error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to authenticate."
    });
  }
};