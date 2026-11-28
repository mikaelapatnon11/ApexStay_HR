import bcrypt from "bcryptjs";
import { User } from "../models/userModel.js";
import { HRActivity } from "../models/hrModel.js";

export const loginPage = (req,res) => {
  if(req.session.user) return res.redirect("/dashboard");
  res.render("login",{title:"ApexStay HR Login"});
};
export const loginUser = async (req,res) => {
  try {
    const {email,password}=req.body;
    const user=await User.findOne({where:{email,account_status:"Active"}});
    if(!user || !(await bcrypt.compare(password||"",user.password))) {
      req.flash("error_msg","Invalid email or password.");
      return res.redirect("/login");
    }
    req.session.user={id:user.id,name:user.name,email:user.email,role:user.role};
    req.session.userId=user.id;
    await HRActivity.create({actor_id:user.id,actor_name:user.name,action:"Login",entity_type:"Authentication",details:`${user.name} signed in`});
    res.redirect("/dashboard");
  } catch(e) {
    console.error(e);req.flash("error_msg","Unable to sign in.");res.redirect("/login");
  }
};
export const logoutUser = (req,res) => {
  const user=req.session?.user;
  if(user) HRActivity.create({actor_id:user.id,actor_name:user.name,action:"Logout",entity_type:"Authentication",details:`${user.name} signed out`}).finally(()=>req.session.destroy(()=>res.redirect("/login")));
  else req.session.destroy(()=>res.redirect("/login"));
};

export const registerPage = async (req,res) => {
  if(req.session.user) return res.redirect("/dashboard");
  const accountCount = await User.count();
  res.render("register",{title:"Register ApexStay HR",isFirstAccount:accountCount===0});
};

export const registerUser = async (req,res) => {
  try {
    const {first_name,last_name,name,email,password,confirmPassword,employee_code,hotel_workspace,job_title}=req.body;
    const cleanName=(`${first_name||""} ${last_name||""}`).trim() || (name||"").trim();
    const cleanEmail=(email||"").trim().toLowerCase();

    if(!cleanName || !cleanEmail || !password || !confirmPassword) {
      req.flash("error_msg","Please complete all registration fields.");
      return res.redirect("/register");
    }
    if(password.length < 8) {
      req.flash("error_msg","Password must be at least 8 characters.");
      return res.redirect("/register");
    }
    if(password !== confirmPassword) {
      req.flash("error_msg","Passwords do not match.");
      return res.redirect("/register");
    }
    const existing=await User.findOne({where:{email:cleanEmail}});
    if(existing) {
      req.flash("error_msg","An account with this email already exists.");
      return res.redirect("/register");
    }

    // The first account becomes the administrator. Public registrations after
    // that are limited to Staff and cannot grant themselves elevated access.
    const firstAccount=(await User.count())===0;
    const user=await User.create({
      name:cleanName,
      email:cleanEmail,
      password:await bcrypt.hash(password,10),
      employee_code:(employee_code||"").trim() || null,
      hotel_workspace:(hotel_workspace||"").trim() || null,
      job_title:(job_title||"").trim() || null,
      role:firstAccount?"admin":"staff",
      account_status:"Active"
    });

    req.flash("success_msg",firstAccount
      ?"Registration successful. Your first account is the ApexStay administrator. Please sign in."
      :"Registration successful. Your staff account is ready. Please sign in.");
    res.redirect("/login");
  } catch(e) {
    console.error("Registration error:",e);
    req.flash("error_msg","Unable to create your account. Please try again.");
    res.redirect("/register");
  }
};
