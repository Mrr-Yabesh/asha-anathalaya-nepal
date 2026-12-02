(() => {
  const cfg = window.ASHA_CONFIG || {};
  const $ = (s) => document.querySelector(s);
  const state = { db:null, user:null, profile:null, page:"dashboard", children:[], classes:[], groups:[], families:[], staff:[], docs:[] };
  const esc = (v) => String(v ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
  const isAdmin = () => state.profile?.role === "admin";
  const notify = (msg, error=false) => { const n=$("#notice"); n.textContent=msg; n.classList.remove("hidden"); n.classList.toggle("error",error); window.scrollTo({top:0,behavior:"smooth"}); };
  const clearNotice = () => $("#notice").classList.add("hidden");
  const date = (v) => v ? esc(v) : "—";
  const nameOf = c => [c.first_name,c.middle_name,c.last_name].filter(Boolean).join(" ");
  const field = (label,name,type="text",required=false,value="") => `<label>${label}<input name="${name}" type="${type}" ${required?"required":""} value="${esc(value)}"></label>`;
  const selectField = (label,name,items,selected="",placeholder="Select") => `<label>${label}<select name="${name}"><option value="">${placeholder}</option>${items.map(x=>`<option value="${esc(x.id)}" ${x.id===selected?"selected":""}>${esc(x.label)}</option>`).join("")}</select></label>`;
  const ADMIN_LOGIN_ID = "admin-001";
  // Supabase Auth requires an email/phone identifier. This private alias lets
  // the admin type admin-001 while the account remains a normal Auth user.
  const ADMIN_AUTH_EMAIL = "admin-001@asha-anathalaya.org";
  const ensureDb = () => {
    const lib = window.supabase;
    if (!lib?.createClient) throw new Error("The Supabase JavaScript library did not load. Check your internet connection or try refreshing the page.");
    if (!cfg.SUPABASE_URL || !cfg.SUPABASE_ANON_KEY) throw new Error("Supabase URL or publishable key is missing in config.js.");
    if (!/^https:\/\//i.test(cfg.SUPABASE_URL)) throw new Error("Supabase Project URL must begin with https://.");
    if (!state.db) state.db = lib.createClient(cfg.SUPABASE_URL.replace(/\/$/, ""), cfg.SUPABASE_ANON_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    return state.db;
  };
  async function checkSupabaseReachable(){
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    try {
      const response = await fetch(cfg.SUPABASE_URL.replace(/\/$/, "") + "/auth/v1/health", {
        method: "GET", headers: { apikey: cfg.SUPABASE_ANON_KEY }, signal: controller.signal
      });
      return { reachable: true, status: response.status };
    } catch (e) {
      if (e.name === "AbortError") throw new Error("Supabase did not respond within 10 seconds. Check your internet connection and Project URL.");
      throw new Error("Cannot reach Supabase. The website is online, but the Supabase server request is blocked or the Project URL is incorrect. Check the URL, internet connection, and try again.");
    } finally { clearTimeout(timer); }
  }
  function explainAuthError(err){
    const message = String(err?.message || err || "Unknown error");
    if (/failed to fetch|networkerror|load failed|fetch failed/i.test(message)) return "Cannot connect to Supabase. Check your Project URL and publishable key in config.js, then refresh the website. This is a connection problem, not a wrong password.";
    if (/invalid login credentials/i.test(message)) return "Incorrect Admin ID/email or password. Also confirm the Auth user exists in Supabase → Authentication → Users.";
    if (/email not confirmed/i.test(message)) return "This account's email is not confirmed. In Supabase → Authentication → Users, open the account and confirm it, or enable auto-confirm when creating it.";
    if (/invalid api key|apikey/i.test(message)) return "Supabase rejected the publishable key. Copy the publishable key from the same project into config.js.";
    if (/user not found/i.test(message)) return "This login account does not exist yet. Create it in Supabase → Authentication → Users.";
    return message;
  }
  async function loadProfile(){
    const db=ensureDb();
    const {data,error}=await db.from("profiles").select("id,full_name,role,is_active").eq("id",state.user.id).single();
    if(error) throw error;
    if(!data || !data.is_active) throw new Error("Your account is not active in the application. Ask the administrator to check your profile.");
    state.profile=data;
  }
  async function loadAll(){
    const db=ensureDb();
    const tables=["children","classes","family_groups","household_families","staff","child_documents"];
    const results=await Promise.all(tables.map(t=>db.from(t).select("*").order("created_at",{ascending:false}).limit(1000)));
    results.forEach((r,i)=>{if(r.error) throw r.error; state[["children","classes","groups","families","staff","docs"][i]]=r.data||[];});
  }
  async function startApp(){
    $("#loginView").classList.add("hidden"); $("#appView").classList.remove("hidden");
    $("#userName").textContent=state.profile.full_name||state.user.email;
    $("#userRole").textContent=state.profile.role;
    $("#roleTag").textContent=state.profile.role.toUpperCase();
    await loadAll(); render();
  }
  function render(){
    clearNotice();
    document.querySelectorAll(".nav-btn").forEach(b=>b.classList.toggle("active",b.dataset.page===state.page));
    const titles={dashboard:"Dashboard",children:"Children Register",classes:"Classes",groups:"Family Groups",families:"Household Families",staff:"Staff Register",documents:"Child Documents"};
    $("#pageTitle").textContent=titles[state.page]||"Dashboard";
    const fn={dashboard:dashboardPage,children:childrenPage,classes:classesPage,groups:groupsPage,families:familiesPage,staff:staffPage,documents:documentsPage};
    $("#pageContent").innerHTML=fn[state.page]();
    bindPage();
  }
  function dashboardPage(){
    const active=state.children.filter(x=>x.status==="active").length;
    return `<div class="grid">
      <div class="stat"><small>Total children</small><strong>${state.children.length}</strong></div>
      <div class="stat"><small>Currently active</small><strong>${active}</strong></div>
      <div class="stat"><small>Family groups</small><strong>${state.groups.length}</strong></div>
      <div class="stat"><small>Staff members</small><strong>${state.staff.length}</strong></div>
    </div><div class="panel"><div class="panel-head"><h3>Welcome, ${esc(state.profile.full_name||"Administrator")}</h3><span class="pill">${esc(state.profile.role)}</span></div><p class="muted">Use the menu to manage institutional records. Children who are transferred, leave, or complete care remain in the historical register.</p><div class="actions"><button class="secondary" data-go="children">Open children register</button><button class="secondary" data-go="documents">View documents</button></div></div>
    <div class="panel"><h3>Recent child records</h3>${childrenTable(state.children.slice(0,6),false)}</div>`;
  }
  function childrenTable(rows,actions=true){
    if(!rows.length)return `<div class="empty">No child records found.</div>`;
    return `<div class="table-wrap"><table><thead><tr><th>Student ID</th><th>Child name</th><th>Class</th><th>Roll no.</th><th>Gender</th><th>Status</th>${actions?'<th>Action</th>':""}</tr></thead><tbody>${rows.map(c=>`<tr><td><b>${esc(c.student_id)}</b></td><td>${esc(nameOf(c))}</td><td>${esc(state.classes.find(x=>x.id===c.class_id)?.class_name||"—")}</td><td>${esc(c.roll_number||"—")}</td><td>${esc(c.gender||"—")}</td><td><span class="pill ${esc(c.status)}">${esc(c.status)}</span></td>${actions?`<td><button class="secondary small-btn" data-edit-child="${c.id}">Edit</button></td>`:""}</tr>`).join("")}</tbody></table></div>`;
  }
  function childrenPage(){
    return `<div class="toolbar"><input id="childSearch" placeholder="Search name or Student ID"><select id="statusFilter"><option value="">All statuses</option><option>active</option><option>transferred</option><option>left</option><option>completed</option></select>${isAdmin()?'<button class="primary" id="addChild">+ Add child</button>':""}<button class="secondary" id="exportChildren">Export CSV</button></div><div id="childTable">${childrenTable(state.children)}</div><div id="childFormHost"></div>`;
  }
  function childForm(c={}){
    const editing=!!c.id;
    return `<div class="panel"><div class="panel-head"><h3>${editing?"Edit child record":"Add child record"}</h3><button class="secondary" id="cancelChild">Close</button></div>
    <form id="childForm"><div class="form-grid">
      ${field("Student ID *","student_id","text",true,c.student_id||"")}
      ${field("First name *","first_name","text",true,c.first_name||"")}
      ${field("Middle name","middle_name","text",false,c.middle_name||"")}
      ${field("Last name","last_name","text",false,c.last_name||"")}
      ${field("Date of birth","date_of_birth","date",false,c.date_of_birth||"")}
      <label>Gender<select name="gender"><option value="">Select</option>${["Male","Female","Other"].map(x=>`<option ${c.gender===x?"selected":""}>${x}</option>`).join("")}</select></label>
      ${field("Admission date","admission_date","date",false,c.admission_date||"")}
      ${selectField("Class","class_id",state.classes.map(x=>({id:x.id,label:x.class_name})),c.class_id)}
      ${field("Roll number","roll_number","text",false,c.roll_number||"")}
      ${field("School name","school_name","text",false,c.school_name||"")}
      ${selectField("Household family","household_family_id",state.families.map(x=>({id:x.id,label:x.family_name})),c.household_family_id)}
      ${field("Guardian name","guardian_name","text",false,c.guardian_name||"")}
      ${field("Guardian relationship","guardian_relationship","text",false,c.guardian_relationship||"")}
      ${field("Guardian phone","guardian_phone","tel",false,c.guardian_phone||"")}
      ${field("Permanent address","permanent_address","text",false,c.permanent_address||"")}
      ${field("Current address","current_address","text",false,c.current_address||"")}
      <label>Status<select name="status">${["active","transferred","left","completed"].map(x=>`<option value="${x}" ${c.status===x?"selected":""}>${x}</option>`).join("")}</select></label>
      ${field("Leaving / transfer date","leaving_date","date",false,c.leaving_date||"")}
      <label class="wide">Notes<textarea name="notes" rows="2">${esc(c.notes||"")}</textarea></label>
    </div><input type="hidden" name="id" value="${esc(c.id||"")}"><div class="actions" style="margin-top:16px"><button class="primary" type="submit">Save record</button></div></form></div>`;
  }
  function simpleTable(rows,cols,editAttr){
    if(!rows.length)return `<div class="empty">No records yet.</div>`;
    return `<div class="table-wrap"><table><thead><tr>${cols.map(c=>`<th>${c.label}</th>`).join("")}${isAdmin()?"<th>Action</th>":""}</tr></thead><tbody>${rows.map(r=>`<tr>${cols.map(c=>`<td>${esc(c.value(r)||"—")}</td>`).join("")}${isAdmin()?`<td><button class="secondary" ${editAttr}="${r.id}">Edit</button></td>`:""}</tr>`).join("")}</tbody></table></div>`;
  }
  function classesPage(){return `<div class="toolbar">${isAdmin()?'<button class="primary" id="addClass">+ Add class</button>':""}</div><div id="classFormHost"></div>${simpleTable(state.classes,[{label:"Class",value:r=>r.class_name},{label:"Sort order",value:r=>r.sort_order},{label:"Status",value:r=>r.is_active?"Active":"Inactive"}],"data-edit-class")}`;}
  function groupsPage(){return `<div class="toolbar">${isAdmin()?'<button class="primary" id="addGroup">+ Add family group</button>':""}</div><div id="groupFormHost"></div>${simpleTable(state.groups,[{label:"Group",value:r=>r.group_name},{label:"Code",value:r=>r.group_code},{label:"In-charge",value:r=>r.house_parent_or_incharge},{label:"Phone",value:r=>r.contact_phone}],"data-edit-group")}`;}
  function familiesPage(){return `<div class="toolbar">${isAdmin()?'<button class="primary" id="addFamily">+ Add household</button>':""}</div><div id="familyFormHost"></div>${simpleTable(state.families,[{label:"Family",value:r=>r.family_name},{label:"Code",value:r=>r.family_code},{label:"District",value:r=>r.district},{label:"Contact",value:r=>r.contact_phone}],"data-edit-family")}`;}
  function staffPage(){return `<div class="toolbar">${isAdmin()?'<button class="primary" id="addStaff">+ Add staff</button>':""}<button class="secondary" id="exportStaff">Export CSV</button></div><div id="staffFormHost"></div>${simpleTable(state.staff,[{label:"Name",value:r=>r.full_name},{label:"Designation",value:r=>r.designation},{label:"Phone",value:r=>r.phone},{label:"Email",value:r=>r.email},{label:"Status",value:r=>r.status}],"data-edit-staff")}`;}
  function documentsPage(){
    return `<div class="panel"><div class="panel-head"><h3>Child documents</h3></div><p class="muted">Files are stored in private Supabase buckets. Viewers can read/download; only administrators can upload.</p>${isAdmin()?`<form id="uploadForm"><div class="form-grid">${selectField("Child *","child_id",state.children.map(c=>({id:c.id,label:`${c.student_id} — ${nameOf(c)}`})))}<label>Document type<select name="document_type"><option value="birth_certificate">Birth certificate</option><option value="registration_form">Registration form</option><option value="photo">Photo</option><option value="transfer_certificate">Transfer certificate</option><option value="medical">Medical</option><option value="other">Other</option></select></label><label class="wide">Choose file<input type="file" name="file" required accept=".pdf,image/png,image/jpeg,image/webp"></label></div><button class="primary" type="submit">Upload document</button></form>`:""}</div>
    ${state.docs.length?`<div class="table-wrap"><table><thead><tr><th>Student</th><th>Document</th><th>Type</th><th>Uploaded</th><th>Action</th></tr></thead><tbody>${state.docs.map(d=>{const c=state.children.find(x=>x.id===d.child_id);return `<tr><td>${esc(c?.student_id||"Unknown")}</td><td>${esc(d.file_name)}</td><td>${esc(d.document_type.replaceAll("_"," "))}</td><td>${date(d.uploaded_at?.slice(0,10))}</td><td><button class="secondary" data-download-doc="${d.id}">Download</button></td></tr>`}).join("")}</tbody></table></div>`:`<div class="empty">No documents uploaded.</div>`}`;
  }
  async function saveSimple(table,form,host,columns){
    const data=Object.fromEntries(new FormData(form).entries()); const id=data.id; delete data.id;
    Object.keys(data).forEach(k=>{if(data[k]==="")data[k]=null;});
    const payload={}; columns.forEach(k=>payload[k]=data[k]??null);
    if(table==="classes" && payload.sort_order!==null)payload.sort_order=Number(payload.sort_order||0);
    const q=id?state.db.from(table).update(payload).eq("id",id):state.db.from(table).insert(payload);
    const {error}=await q; if(error)throw error;
    await loadAll(); render(); notify("Record saved successfully.");
  }
  function bindPage(){
    $("#pageContent").querySelectorAll("[data-go]").forEach(b=>b.onclick=()=>{state.page=b.dataset.go;render();});
    if($("#addChild"))$("#addChild").onclick=()=>{$("#childFormHost").innerHTML=childForm({status:"active"});bindChildForm();};
    if($("#cancelChild"))$("#cancelChild").onclick=()=>$("#childFormHost").innerHTML="";
    document.querySelectorAll("[data-edit-child]").forEach(b=>b.onclick=()=>{const c=state.children.find(x=>x.id===b.dataset.editChild);$("#childFormHost").innerHTML=childForm(c);bindChildForm();});
    const filterChildren=()=>{const q=($("#childSearch")?.value||"").toLowerCase(),s=$("#statusFilter")?.value||"";const rows=state.children.filter(c=>(!s||c.status===s)&&(`${c.student_id} ${nameOf(c)}`).toLowerCase().includes(q));$("#childTable").innerHTML=childrenTable(rows);document.querySelectorAll("[data-edit-child]").forEach(b=>b.onclick=()=>{const c=state.children.find(x=>x.id===b.dataset.editChild);$("#childFormHost").innerHTML=childForm(c);bindChildForm();});};
    if($("#childSearch"))$("#childSearch").oninput=filterChildren;if($("#statusFilter"))$("#statusFilter").onchange=filterChildren;
    if($("#exportChildren"))$("#exportChildren").onclick=()=>downloadCSV("children.csv",state.children.map(c=>({"Student ID":c.student_id,Name:nameOf(c),Class:state.classes.find(x=>x.id===c.class_id)?.class_name||"",Roll:c.roll_number||"",Gender:c.gender||"",Status:c.status})));
    if($("#exportStaff"))$("#exportStaff").onclick=()=>downloadCSV("staff.csv",state.staff);
    bindSimple("addClass","classFormHost","classes",[{n:"class_name",l:"Class name",req:true},{n:"sort_order",l:"Sort order",type:"number"}],["class_name","sort_order"]);
    bindSimple("addGroup","groupFormHost","family_groups",[{n:"group_name",l:"Group name",req:true},{n:"group_code",l:"Group code"},{n:"house_parent_or_incharge",l:"In-charge"},{n:"contact_phone",l:"Phone"},{n:"notes",l:"Notes"}],["group_name","group_code","house_parent_or_incharge","contact_phone","notes"]);
    bindSimple("addFamily","familyFormHost","household_families",[{n:"family_name",l:"Family name",req:true},{n:"family_code",l:"Family code"},{n:"district",l:"District"},{n:"municipality",l:"Municipality"},{n:"ward_no",l:"Ward no."},{n:"contact_person",l:"Contact person"},{n:"contact_phone",l:"Phone"},{n:"address",l:"Address"}],["family_name","family_code","district","municipality","ward_no","contact_person","contact_phone","address"]);
    bindSimple("addStaff","staffFormHost","staff",[{n:"full_name",l:"Full name",req:true},{n:"staff_code",l:"Staff code"},{n:"designation",l:"Designation"},{n:"phone",l:"Phone"},{n:"email",l:"Email",type:"email"},{n:"address",l:"Address"},{n:"joining_date",l:"Joining date",type:"date"}],["full_name","staff_code","designation","phone","email","address","joining_date"]);
    document.querySelectorAll("[data-edit-class]").forEach(b=>b.onclick=()=>editSimple("classes",b.dataset.editClass,"classFormHost",[{n:"class_name",l:"Class name",req:true},{n:"sort_order",l:"Sort order",type:"number"}],["class_name","sort_order"]));
    document.querySelectorAll("[data-edit-group]").forEach(b=>b.onclick=()=>editSimple("family_groups",b.dataset.editGroup,"groupFormHost",[{n:"group_name",l:"Group name",req:true},{n:"group_code",l:"Group code"},{n:"house_parent_or_incharge",l:"In-charge"},{n:"contact_phone",l:"Phone"},{n:"notes",l:"Notes"}],["group_name","group_code","house_parent_or_incharge","contact_phone","notes"]));
    document.querySelectorAll("[data-edit-family]").forEach(b=>b.onclick=()=>editSimple("household_families",b.dataset.editFamily,"familyFormHost",[{n:"family_name",l:"Family name",req:true},{n:"family_code",l:"Family code"},{n:"district",l:"District"},{n:"municipality",l:"Municipality"},{n:"ward_no",l:"Ward no."},{n:"contact_person",l:"Contact person"},{n:"contact_phone",l:"Phone"},{n:"address",l:"Address"}],["family_name","family_code","district","municipality","ward_no","contact_person","contact_phone","address"]));
    document.querySelectorAll("[data-edit-staff]").forEach(b=>b.onclick=()=>editSimple("staff",b.dataset.editStaff,"staffFormHost",[{n:"full_name",l:"Full name",req:true},{n:"staff_code",l:"Staff code"},{n:"designation",l:"Designation"},{n:"phone",l:"Phone"},{n:"email",l:"Email",type:"email"},{n:"address",l:"Address"},{n:"joining_date",l:"Joining date",type:"date"}],["full_name","staff_code","designation","phone","email","address","joining_date"]));
    if($("#uploadForm"))$("#uploadForm").onsubmit=uploadDocument;
    document.querySelectorAll("[data-download-doc]").forEach(b=>b.onclick=()=>downloadDocument(b.dataset.downloadDoc));
  }
  function bindChildForm(){
    const f=$("#childForm");if(!f)return;
    f.onsubmit=async e=>{e.preventDefault();try{const d=Object.fromEntries(new FormData(f).entries());const id=d.id;delete d.id;["middle_name","last_name","date_of_birth","gender","admission_date","class_id","roll_number","school_name","household_family_id","guardian_name","guardian_relationship","guardian_phone","permanent_address","current_address","leaving_date","notes"].forEach(k=>{if(d[k]==="")d[k]=null;});const q=id?state.db.from("children").update(d).eq("id",id):state.db.from("children").insert(d);const {error}=await q;if(error)throw error;await loadAll();render();notify("Child record saved. Historical record preserved.");}catch(err){notify(err.message,true);}};
  }
  function bindSimple(addId,hostId,table,fields,columns){
    const btn=$("#"+addId);if(btn)btn.onclick=()=>showSimpleForm(hostId,table,fields,columns,{});
  }
  function editSimple(table,id,host,fields,columns){const row=state[({classes:"classes",family_groups:"groups",household_families:"families",staff:"staff"})[table]].find(x=>x.id===id);showSimpleForm(host,table,fields,columns,row);}
  function showSimpleForm(hostId,table,fields,columns,row){
    const host=$("#"+hostId);host.innerHTML=`<div class="panel"><div class="panel-head"><h3>${row.id?"Edit":"Add"} record</h3><button class="secondary" id="closeSimple">Close</button></div><form id="simpleForm"><div class="form-grid">${fields.map(x=>field(x.l,x.n,x.type||"text",!!x.req,row[x.n]??"")).join("")}</div><input type="hidden" name="id" value="${esc(row.id||"")}"><button class="primary" style="margin-top:14px" type="submit">Save</button></form></div>`;
    $("#closeSimple").onclick=()=>host.innerHTML="";
    $("#simpleForm").onsubmit=async e=>{e.preventDefault();try{await saveSimple(table,e.target,host,columns);}catch(err){notify(err.message,true);}};
  }
  async function uploadDocument(e){
    e.preventDefault();try{const d=Object.fromEntries(new FormData(e.target).entries());const file=d.file;if(!d.child_id||!file)throw new Error("Choose a child and a file.");const photo=d.document_type==="photo";const bucket=photo?"student-photos":"student-documents";const clean=file.name.replace(/[^a-zA-Z0-9._-]/g,"_");const path=`${d.child_id}/${Date.now()}_${clean}`;const {error:upErr}=await state.db.storage.from(bucket).upload(path,file,{contentType:file.type,upsert:false});if(upErr)throw upErr;const {error:dbErr}=await state.db.from("child_documents").insert({child_id:d.child_id,document_type:d.document_type,file_name:file.name,bucket_id:bucket,storage_path:path,mime_type:file.type,file_size_bytes:file.size});if(dbErr){await state.db.storage.from(bucket).remove([path]);throw dbErr;}await loadAll();render();notify("Document uploaded to private storage.");}catch(err){notify(err.message,true);}
  }
  async function downloadDocument(id){
    try{const d=state.docs.find(x=>x.id===id);if(!d)throw new Error("Document not found.");const {data,error}=await state.db.storage.from(d.bucket_id).createSignedUrl(d.storage_path,60);if(error)throw error;const a=document.createElement("a");a.href=data.signedUrl;a.target="_blank";a.rel="noopener";a.click();}catch(err){notify(err.message,true);}
  }
  function downloadCSV(filename,rows){
    if(!rows.length){notify("There are no records to export.",true);return;}
    const headers=Object.keys(rows[0]);const csv=[headers,...rows.map(r=>headers.map(h=>r[h]??""))].map(row=>row.map(v=>`"${String(v).replace(/"/g,'""')}"`).join(",")).join("\\r\\n");
    const blob=new Blob(["\\ufeff"+csv],{type:"text/csv;charset=utf-8"});const a=document.createElement("a");a.href=URL.createObjectURL(blob);a.download=filename;a.click();URL.revokeObjectURL(a.href);
  }
  async function login(e){
    e.preventDefault();
    const message = $("#loginMessage");
    message.textContent = "Checking secure connection…";
    const typedId = $("#email").value.trim();
    const email = typedId.toLowerCase() === ADMIN_LOGIN_ID ? ADMIN_AUTH_EMAIL : typedId;
    try {
      await checkSupabaseReachable();
      const db = ensureDb();
      message.textContent = "Connecting securely…";
      const {data,error} = await db.auth.signInWithPassword({email, password:$("#password").value});
      if(error) throw error;
      state.user = data.user;
      await loadProfile();
      await startApp();
    } catch(err) {
      message.textContent = explainAuthError(err);
      try { await state.db?.auth.signOut(); } catch {}
    }
  }
  async function init(){
    try {
      const db = ensureDb();
      const {data,error} = await db.auth.getSession();
      if(error) throw error;
      if(data.session){state.user=data.session.user;await loadProfile();await startApp();}
    } catch(err) {
      $("#loginMessage").textContent = explainAuthError(err);
    }
  }
  $("#loginForm").addEventListener("submit",login);
  $("#logoutBtn").addEventListener("click",async()=>{await state.db.auth.signOut();state.user=null;state.profile=null;$("#appView").classList.add("hidden");$("#loginView").classList.remove("hidden");});
  $("#nav").addEventListener("click",e=>{const b=e.target.closest("[data-page]");if(!b)return;state.page=b.dataset.page;render();});
  init();
})();