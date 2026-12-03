import React, { useEffect, useMemo, useRef, useState } from "react";
import { Activity, HeartPulse, UploadCloud, FileText, Download, Trash2, LogIn, LogOut, ShieldCheck, Menu, X, Search, ChevronDown, AlertCircle, CheckCircle2, Clock3, Database, Cloud, HardDrive, ArrowUpRight, Stethoscope, Info, LoaderCircle, UserRound, Sparkles, Mail, Send } from "lucide-react";
import { AreaChart, Area, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid } from "recharts";
import { hasSupabase, supabase, BUCKET } from "./lib/supabase";
import { saveLocal, listLocal, deleteLocal } from "./lib/localStore";

const fields = [
  ["age","Age","years",18,100,45], ["sex","Sex","",0,1,1],
  ["cp","Chest pain type","",0,3,0], ["trestbps","Resting blood pressure","mmHg",80,220,120],
  ["chol","Serum cholesterol","mg/dL",100,600,200], ["fbs","Fasting blood sugar > 120 mg/dL","",0,1,0],
  ["restecg","Resting ECG result","",0,2,0], ["thalachh","Maximum heart rate","bpm",60,230,150],
  ["exang","Exercise-induced angina","",0,1,0], ["oldpeak","ST depression (oldpeak)","",0,6,1],
  ["slope","Peak exercise ST slope","",0,2,1], ["ca","Major vessels (0–3)","",0,3,0],
  ["thal","Thalassemia code","",0,7,2]
];
const chartData = [{day:"Mon",value:18},{day:"Tue",value:25},{day:"Wed",value:22},{day:"Thu",value:32},{day:"Fri",value:28},{day:"Sat",value:38},{day:"Sun",value:34}];
const fmt = n => n < 1024 ? `${n} B` : n < 1048576 ? `${(n/1024).toFixed(1)} KB` : `${(n/1048576).toFixed(1)} MB`;

function App() {
  const [session,setSession] = useState(null), [authOpen,setAuthOpen] = useState(false), [authMode,setAuthMode] = useState("signin");
  const [email,setEmail] = useState(""), [password,setPassword] = useState(""), [authBusy,setAuthBusy] = useState(false), [authMsg,setAuthMsg] = useState("");
  const [active,setActive] = useState("Overview"), [mobileNav,setMobileNav] = useState(false);
  const [values,setValues] = useState(Object.fromEntries(fields.map(f=>[f[0],f[5]])));
  const [prediction,setPrediction] = useState(null), [predictBusy,setPredictBusy] = useState(false), [predictError,setPredictError] = useState("");
  const [reportEmail,setReportEmail] = useState(""), [emailBusy,setEmailBusy] = useState(false), [emailMessage,setEmailMessage] = useState("");
  const [uploads,setUploads] = useState([]), [uploadBusy,setUploadBusy] = useState(false), [uploadMsg,setUploadMsg] = useState("");
  const [query,setQuery] = useState(""), [historyFilter,setHistoryFilter] = useState("All files");
  const [toast,setToast] = useState("");
  const fileRef = useRef(null);

  useEffect(() => {
    if (!supabase) return;
    supabase.auth.getSession().then(({data})=>setSession(data.session));
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,s)=>setSession(s));
    return () => subscription.unsubscribe();
  },[]);
  useEffect(() => { refreshUploads(); },[session]);
  async function refreshUploads() {
    const local = await listLocal().catch(()=>[]);
    let cloud = [];
    if (session && supabase) {
      const {data,error} = await supabase.from("uploads").select("*").order("created_at",{ascending:false});
      if (!error) cloud = data || [];
    }
    const cloudNames = new Set(cloud.map(x=>`${x.name}:${x.size}`));
    setUploads([...cloud.map(x=>({...x,source:"cloud"})),...local.filter(x=>!cloudNames.has(`${x.name}:${x.size}`)).map(x=>({...x,source:"local"}))].sort((a,b)=>new Date(b.created_at)-new Date(a.created_at)));
  }
  async function signIn(e) {
    e.preventDefault(); setAuthBusy(true); setAuthMsg("");
    if (!supabase) { setAuthMsg("Add your Supabase URL and anon key to .env.local first."); setAuthBusy(false); return; }
    const result = authMode==="signup" ? await supabase.auth.signUp({email,password}) : await supabase.auth.signInWithPassword({email,password});
    setAuthBusy(false);
    if(result.error) setAuthMsg(result.error.message);
    else { setAuthMsg(authMode==="signup" ? "Check your email to confirm your account." : "Signed in successfully."); if(authMode==="signin") setAuthOpen(false); }
  }
  async function signOut(){ await supabase?.auth.signOut(); setSession(null); }
  async function handleFiles(fileList) {
    const files = [...fileList]; if(!files.length) return;
    setUploadBusy(true); setUploadMsg("");
    for (const file of files) {
      if(file.size > 25*1024*1024){setUploadMsg(`${file.name} exceeds the 25 MB limit.`);continue;}
      try {
        const local = await saveLocal(file);
        if(session && supabase) {
          const path = `${session.user.id}/${Date.now()}-${file.name.replace(/[^a-zA-Z0-9._-]/g,"_")}`;
          const {error:upErr} = await supabase.storage.from(BUCKET).upload(path,file,{upsert:false});
          if(upErr) { setUploadMsg(`Saved locally. Cloud upload failed: ${upErr.message}`); continue; }
          const {error:dbErr} = await supabase.from("uploads").insert({user_id:session.user.id,name:file.name,size:file.size,mime_type:file.type,storage_path:path});
          if(dbErr) setUploadMsg(`File reached cloud storage, but history could not sync: ${dbErr.message}`);
          else setUploadMsg(`${file.name} saved locally and to cloud.`);
        } else setUploadMsg(`${file.name} saved on this device. Sign in to enable cloud backup.`);
        void local;
      } catch(err) { setUploadMsg(err.message || "Upload failed."); }
    }
    await refreshUploads(); setUploadBusy(false);
  }
  async function downloadUpload(item) {
    try {
      let blob;
      if(item.source==="cloud" && supabase) {
        const {data,error}=await supabase.storage.from(BUCKET).download(item.storage_path);
        if(error) throw error; blob=data;
      } else blob=item.blob;
      const url=URL.createObjectURL(blob); const a=document.createElement("a"); a.href=url; a.download=item.name; a.click(); URL.revokeObjectURL(url);
    } catch(e){setToast(e.message || "Could not download file.");}
  }
  async function removeUpload(item) {
    if(!confirm(`Delete ${item.name}?`)) return;
    if(item.source==="cloud" && supabase) {
      await supabase.storage.from(BUCKET).remove([item.storage_path]);
      await supabase.from("uploads").delete().eq("id",item.id);
    } else await deleteLocal(item.id);
    await refreshUploads();
  }
  async function runPrediction(e) {
    e.preventDefault(); setPrediction(null); setPredictError(""); setPredictBusy(true);
    try {
      const res=await fetch(`${import.meta.env.VITE_API_URL || "/api"}/predict`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({features:values})});
      const body=await res.json();
      if(!res.ok) throw new Error(body.detail || "Prediction service unavailable.");
      setPrediction(body);
    } catch(err){setPredictError(err.message);}
    finally{setPredictBusy(false);}
  }
  const apiBase = (import.meta.env.VITE_API_URL || "/api").replace(/\/$/, "");
  async function downloadReport() {
    setEmailMessage("");
    try {
      const res = await fetch(`${apiBase}/report/pdf`, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify({features:values})});
      if (!res.ok) { const body=await res.json().catch(()=>({})); throw new Error(body.detail || "Could not generate the PDF report."); }
      const blob = await res.blob(); const url = URL.createObjectURL(blob);
      const a = document.createElement("a"); a.href=url; a.download="HeartWise_Prediction_Report.pdf"; a.click(); URL.revokeObjectURL(url);
    } catch(err) { setEmailMessage(err.message || "PDF download failed."); }
  }
  async function emailReport(e) {
    e.preventDefault(); setEmailBusy(true); setEmailMessage("");
    try {
      const res=await fetch(`${apiBase}/report/email`, {method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({features:values,recipient_email:reportEmail})});
      const body=await res.json(); if(!res.ok) throw new Error(body.detail || "Could not email the report.");
      setEmailMessage(`Report sent to ${body.recipient}.`);
    } catch(err) { setEmailMessage(err.message || "Email could not be sent."); }
    finally { setEmailBusy(false); }
  }
  const filtered = useMemo(()=>uploads.filter(u=>u.name?.toLowerCase().includes(query.toLowerCase()) && (historyFilter==="All files" || (historyFilter==="Cloud backed" ? u.source==="cloud":u.source==="local"))),[uploads,query,historyFilter]);
  const navItems=[["Overview",Activity],["Predict",HeartPulse],["My uploads",FileText]];
  const nav = (name) => {setActive(name);setMobileNav(false);};
  return <div className="app-shell">
    <aside className={`sidebar ${mobileNav?"open":""}`}>
      <div className="brand"><div className="brand-mark"><HeartPulse size={21}/></div><div><b>heartwise</b><span>HEALTH INTELLIGENCE</span></div><button className="mobile-close" onClick={()=>setMobileNav(false)}><X/></button></div>
      <div className="workspace-label">WORKSPACE</div>
      <nav>{navItems.map(([name,Icon])=><button key={name} className={`nav-item ${active===name?"active":""}`} onClick={()=>nav(name)}><Icon size={18}/>{name}{name==="My uploads"&&uploads.length>0&&<em>{uploads.length}</em>}</button>)}</nav>
      <div className="sidebar-bottom">
        <div className="privacy-card"><ShieldCheck size={18}/><b>Your data, protected</b><p>Uploads are private to your account. Guest files stay on this device.</p></div>
        <div className="profile-row"><div className="avatar">{session?.user?.email?.[0]?.toUpperCase()||"G"}</div><div className="profile-info"><b>{session?.user?.email||"Guest workspace"}</b><span>{session?"Signed in":"Local session"}</span></div>{session?<button className="icon-btn" onClick={signOut} title="Sign out"><LogOut size={16}/></button>:<button className="icon-btn" onClick={()=>setAuthOpen(true)} title="Sign in"><LogIn size={16}/></button>}</div>
      </div>
    </aside>
    {mobileNav&&<div className="scrim" onClick={()=>setMobileNav(false)}/>}
    <main className="main-area">
      <header className="topbar"><button className="mobile-menu" onClick={()=>setMobileNav(true)}><Menu/></button><div className="breadcrumb">Workspace <span>/</span> <b>{active}</b></div><div className="top-actions"><span className="secure-pill"><span/> Secure workspace</span>{session?<button className="user-chip" onClick={signOut}><div className="avatar small">{session.user.email[0].toUpperCase()}</div><span>Account</span><ChevronDown size={14}/></button>:<button className="button button-outline small-btn" onClick={()=>setAuthOpen(true)}><UserRound size={15}/> Sign in</button>}</div></header>
      <div className="page-content">
        {active==="Overview"&&<Overview uploads={uploads} onNavigate={nav} onUpload={()=>fileRef.current?.click()} onAuth={()=>setAuthOpen(true)} session={session}/>}
        {active==="Predict"&&<Predict values={values} setValues={setValues} onSubmit={runPrediction} busy={predictBusy} result={prediction} error={predictError} onDownloadReport={downloadReport} reportEmail={reportEmail} setReportEmail={setReportEmail} onEmailReport={emailReport} emailBusy={emailBusy} emailMessage={emailMessage}/>}
        {active==="My uploads"&&<Uploads uploads={filtered} query={query} setQuery={setQuery} filter={historyFilter} setFilter={setHistoryFilter} onUpload={()=>fileRef.current?.click()} busy={uploadBusy} onDownload={downloadUpload} onDelete={removeUpload} message={uploadMsg} session={session}/>}
      </div>
    </main>
    <input ref={fileRef} type="file" multiple hidden onChange={e=>{handleFiles(e.target.files);e.target.value="";}}/>
    {authOpen&&<div className="modal-backdrop" onClick={()=>setAuthOpen(false)}><div className="auth-modal" onClick={e=>e.stopPropagation()}><button className="modal-close" onClick={()=>setAuthOpen(false)}><X/></button><div className="brand-mark large"><HeartPulse/></div><h2>{authMode==="signin"?"Welcome back":"Create your account"}</h2><p>Sign in to sync your upload history across devices.</p><form onSubmit={signIn}><label>Email address</label><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="you@example.com"/><label>Password</label><input type="password" value={password} onChange={e=>setPassword(e.target.value)} minLength={6} required placeholder="At least 6 characters"/><button className="button button-primary full" disabled={authBusy}>{authBusy?<LoaderCircle className="spin"/>:null}{authMode==="signin"?"Sign in":"Create account"}</button></form>{authMsg&&<div className="inline-message">{authMsg}</div>}<div className="auth-switch">{authMode==="signin"?"New to HeartWise?":"Already have an account?"} <button onClick={()=>{setAuthMode(authMode==="signin"?"signup":"signin");setAuthMsg("");}}>{authMode==="signin"?"Create an account":"Sign in"}</button></div><small>Guest access is available without creating an account.</small></div></div>}
    {toast&&<div className="toast" onClick={()=>setToast("")}>{toast}</div>}
    {uploadBusy&&<div className="upload-indicator"><LoaderCircle className="spin" size={15}/> Saving files…</div>}
  </div>;
}

function PageHeading({eyebrow,title,description,action}){return <div className="page-heading"><div><div className="eyebrow">{eyebrow}</div><h1>{title}</h1><p>{description}</p></div>{action}</div>}
function Overview({uploads,onNavigate,onUpload,onAuth,session}) {
  return <><PageHeading eyebrow="THURSDAY, DECEMBER 03" title="Good to see you." description="Your heart health workspace at a glance." action={<button className="button button-primary" onClick={()=>onNavigate("Predict")}><HeartPulse size={16}/> New assessment</button>}/>
    <section className="hero-panel"><div className="hero-copy"><div className="hero-kicker"><Sparkles size={14}/> YOUR HEALTH, IN FOCUS</div><h2>Understand your heart.<br/><span>Take the next step.</span></h2><p>Explore an educational machine-learning assessment using the clinical indicators from your heart disease research project.</p><button className="button button-white" onClick={()=>onNavigate("Predict")}>Start an assessment <ArrowUpRight size={16}/></button></div><div className="hero-art"><div className="orbit orbit-one"/><div className="orbit orbit-two"/><div className="heart-glow"><HeartPulse size={100} strokeWidth={1.1}/></div><div className="floating-stat"><span className="stat-dot"/><div><b>13 indicators</b><small>Model input features</small></div></div></div></section>
    <div className="section-head"><div><h3>Your workspace</h3><p>Quick access to your tools and files</p></div></div>
    <div className="metric-grid"><button className="metric-card" onClick={()=>onNavigate("Predict")}><div className="metric-icon violet"><Activity/></div><div className="metric-label">Assessment tool</div><div className="metric-value">13 <span>indicators</span></div><div className="metric-foot">Open prediction form <ArrowUpRight size={14}/></div></button><button className="metric-card" onClick={()=>onNavigate("My uploads")}><div className="metric-icon cyan"><Database/></div><div className="metric-label">Saved uploads</div><div className="metric-value">{uploads.length} <span>files</span></div><div className="metric-foot">View your file library <ArrowUpRight size={14}/></div></button><button className="metric-card" onClick={onUpload}><div className="metric-icon green"><UploadCloud/></div><div className="metric-label">File management</div><div className="metric-value">Cloud <span>+ local</span></div><div className="metric-foot">Upload research files <ArrowUpRight size={14}/></div></button></div>
    <div className="lower-grid"><section className="panel chart-panel"><div className="panel-head"><div><h3>Activity overview</h3><p>Illustrative weekly activity — not health measurements</p></div><span className="tag">DEMO DATA</span></div><div className="chart-wrap"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData}><defs><linearGradient id="fill" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#7b78ff" stopOpacity={0.24}/><stop offset="100%" stopColor="#7b78ff" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#263448" vertical={false}/><XAxis dataKey="day" axisLine={false} tickLine={false} tick={{fill:"#8291a6",fontSize:12}}/><YAxis hide/><Tooltip contentStyle={{background:"#101e30",border:"1px solid #29394e",borderRadius:12,color:"#fff"}}/><Area type="monotone" dataKey="value" stroke="#8985ff" strokeWidth={2.5} fill="url(#fill)"/></AreaChart></ResponsiveContainer></div></section><section className="panel storage-panel"><div className="panel-head"><div><h3>Storage status</h3><p>Your files stay accessible</p></div><HardDrive size={19} className="muted"/></div><div className="storage-row"><div className="storage-icon"><HardDrive/></div><div><b>Device storage</b><span>IndexedDB · This browser</span></div><CheckCircle2 className="check"/></div><div className="storage-row"><div className="storage-icon cloud"><Cloud/></div><div><b>Cloud backup</b><span>{session?"Connected to your account":"Sign in to enable backup"}</span></div>{session?<CheckCircle2 className="check"/>:<button className="text-link" onClick={onAuth}>Connect</button>}</div><div className="storage-note"><Info size={15}/> Guest uploads are saved locally. Sign in to sync files between devices.</div></section></div>
    <div className="disclaimer"><ShieldCheck size={18}/><div><b>Important health notice</b><p>This is an educational research demonstration, not a medical device. Predictions are not diagnoses and must not guide treatment decisions. Consult a qualified healthcare professional about symptoms or health concerns.</p></div></div>
  </>;
}
function Predict({values,setValues,onSubmit,busy,result,error,onDownloadReport,reportEmail,setReportEmail,onEmailReport,emailBusy,emailMessage}) {
  return <><PageHeading eyebrow="MACHINE LEARNING TOOL" title="Heart health assessment" description="Enter the 13 clinical indicators used by your notebook's model pipeline." action={<span className="tag"><Activity size={13}/> RESEARCH DEMO</span>}/>
    <div className="predict-layout"><form className="panel predict-form" onSubmit={onSubmit}><div className="panel-head"><div><h3>Patient indicators</h3><p>Use values from a clinician or validated dataset.</p></div><span className="step-label">13 FIELDS</span></div><div className="field-grid">{fields.map(([key,label,unit,min,max])=><div className="field" key={key}><label htmlFor={key}>{label}</label>{(key==="sex"||key==="fbs"||key==="exang")?<select id={key} value={values[key]} onChange={e=>setValues(v=>({...v,[key]:Number(e.target.value)}))}>{(key==="sex"?[[0,"Female"],[1,"Male"]]:[[0,"No"],[1,"Yes"]]).map(([v,l])=><option value={v} key={v}>{l}</option>)}</select>:<input id={key} type="number" min={min} max={max} step={key==="oldpeak"?0.1:1} value={values[key]} onChange={e=>setValues(v=>({...v,[key]:Number(e.target.value)}))} required/>}{unit&&<span className="unit">{unit}</span>}</div>)}</div><button className="button button-primary full predict-button" disabled={busy}>{busy?<LoaderCircle className="spin"/>:<HeartPulse size={17}/>} {busy?"Analyzing indicators…":"Run prediction"}</button><p className="form-note"><ShieldCheck size={14}/> Values are sent to the configured prediction API. Avoid entering identifiable patient information.</p></form>
    <aside className="result-column"><div className="panel result-panel"><div className="panel-head"><div><h3>Assessment result</h3><p>Model output appears here</p></div><div className="result-icon"><HeartPulse/></div></div>{result?<div className="result-content"><div className={`result-status ${result.prediction===1?"warning":"positive"}`}>{result.prediction===1?"Elevated model signal":"Lower model signal"}</div><div className="result-big">{result.label}</div><p>{result.message || "This is a machine-learning classification only. It is not a clinical risk score."}</p>{result.probability!=null&&<div className="probability"><div><span>Model probability</span><b>{(result.probability*100).toFixed(1)}%</b></div><div className="progress"><span style={{width:`${Math.max(0,Math.min(100,result.probability*100))}%`}}/></div></div>}<small>Model: {result.model || "Configured classifier"}</small><div className="report-actions"><button type="button" className="button button-outline" onClick={onDownloadReport}><Download size={16}/> Download PDF report</button><form className="email-report" onSubmit={onEmailReport}><label htmlFor="report-email">Email this report</label><div className="email-report-row"><input id="report-email" type="email" value={reportEmail} onChange={e=>setReportEmail(e.target.value)} placeholder="name@example.com" required/><button className="button button-primary" type="submit" disabled={emailBusy}>{emailBusy?<LoaderCircle className="spin"/>:<Send size={15}/>} {emailBusy?"Sending…":"Send"}</button></div></form>{emailMessage&&<p className="report-message" role="status">{emailMessage}</p>}</div></div>:<div className="empty-result"><div className="empty-pulse"><HeartPulse size={34}/></div><b>Waiting for your assessment</b><p>Complete the indicators and run the model to see its classification.</p></div>}{error&&<div className="error-box"><AlertCircle size={17}/><div><b>Prediction unavailable</b><p>{error}</p><small>Train and place the model artifact as described in the setup guide.</small></div></div>}</div><div className="notice-card"><Info size={17}/><div><b>About this model</b><p>This website uses your original CatBoost + XGBoost + SVM stacking classifier. The PDF report includes the prediction and all 13 submitted parameters. Email delivery requires SMTP settings on the backend.</p></div></div></aside></div>
  </>;
}
function Uploads({uploads,query,setQuery,filter,setFilter,onUpload,busy,onDownload,onDelete,message,session}) {
  return <><PageHeading eyebrow="FILE LIBRARY" title="Your uploads" description="A single place for datasets, notebooks, reports and previous uploads." action={<button className="button button-primary" onClick={onUpload}><UploadCloud size={16}/> Upload files</button>}/>
    <div className="upload-drop" onClick={onUpload}><div className="drop-icon"><UploadCloud size={25}/></div><div><b>Drop files here or browse</b><p>Up to 25 MB per file · Multiple files supported</p></div><button className="button button-outline" type="button">Choose files</button></div>
    {message&&<div className="inline-message">{message}</div>}
    <div className="library-toolbar"><div className="searchbox"><Search size={16}/><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search your files…"/></div><select value={filter} onChange={e=>setFilter(e.target.value)}><option>All files</option><option>Cloud backed</option><option>Local only</option></select><span className="file-count">{uploads.length} files</span></div>
    <div className="panel file-table"><div className="file-table-head"><span>FILE NAME</span><span>SIZE</span><span>STORAGE</span><span>UPLOADED</span><span>ACTIONS</span></div>{uploads.length===0?<div className="empty-files"><FileText size={30}/><b>No files found</b><p>Upload a file to start building your research library.</p></div>:uploads.map(f=><div className="file-row" key={`${f.source}-${f.id}`}><div className="file-name"><div className="file-type"><FileText size={18}/></div><div><b>{f.name}</b><small>{f.mime_type||f.type||"File"}</small></div></div><span>{fmt(f.size||0)}</span><span><span className={`storage-badge ${f.source}`}>{f.source==="cloud"?<Cloud size={12}/>:<HardDrive size={12}/>} {f.source==="cloud"?"Cloud":"This device"}</span></span><span>{new Date(f.created_at).toLocaleDateString()}</span><div className="file-actions"><button className="icon-btn" title="Download" onClick={()=>onDownload(f)}><Download size={16}/></button><button className="icon-btn danger" title="Delete" onClick={()=>onDelete(f)}><Trash2 size={16}/></button></div></div>)}</div>
    <div className="library-foot"><div><ShieldCheck size={16}/> {session?"Cloud sync enabled for this account":"Guest mode: files remain in this browser"}</div><span>Local + cloud history</span></div>
  </>;
}
export default App;
