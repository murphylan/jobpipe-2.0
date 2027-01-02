"use client";
import {useState} from "react";
import type { View } from "./Sidebar";
export default function OnboardingSteps({onGo}:{onGo:(v:View)=>void}){const [msg,setMsg]=useState("");const copy=async(t:string)=>{try{await navigator.clipboard.writeText(t);setMsg("已复制，请粘贴到 AI 助手对话框")}catch{setMsg(t)}};return <div className="card"><h2>快速上手四步</h2><ol><li>连接 AI 助手 <button className="btn" onClick={()=>onGo("settings")}>打开设置</button></li><li>完善资料与简历 <button className="btn" onClick={()=>copy("请帮我完善个人资料并导入简历")}>复制 Agent 指令</button></li><li>设置求职目标 <button className="btn" onClick={()=>copy("请帮我设置求职目标")}>复制 Agent 指令</button></li><li>开始寻找工作（专用求职邮箱推荐） <button className="btn" onClick={()=>copy("请开始寻找适合我的工作")}>复制 Agent 指令</button></li></ol>{msg&&<p>{msg}</p>}</div>}
