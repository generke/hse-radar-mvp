import { AuthScreen } from "@/components/auth-screen";
import { Dashboard, type AdminAccessUser, type Tab } from "@/components/dashboard";
import type { AuditEvent, TaskEvidence, TaskItem, TeamMember } from "@/components/product-panels";
import type { LearningAssignment, LearningAttempt, LearningCourse, VisionCamera, VisionEvent } from "@/components/module-panels";
import type { JobProfile } from "@/components/positions-panel";
import type { UserNotification } from "@/components/notification-center";
import { normalizePermissions, sectionKeys, type SectionKey } from "@/lib/access";
import { createClient } from "@/lib/supabase/server";
import { PasswordChangeScreen } from "@/components/password-change-screen";
import type { SafetyIncident, SafetyLocation } from "@/components/safety-records";

export const dynamic = "force-dynamic";
type MembershipRow = {
  organization_id:string; role:string; created_at:string; section_permissions?:SectionKey[];is_active?:boolean;
  organizations:{ id:string; name:string; plan:string; subscription_status:string; subscription_expires_at?:string|null } | { id:string; name:string; plan:string; subscription_status:string; subscription_expires_at?:string|null }[] | null;
};
type SearchParams={focus?:string;capture?:string;org?:string;section?:string;invitation?:string};
type ProfileRow={id:string;full_name?:string|null;email?:string|null};
type DashboardRow=Record<string,unknown>&{id:string;organization_id?:string};
const related=<T,>(value:T|T[]|null):T|undefined=>Array.isArray(value)?value[0]:value||undefined;
const empty=()=>Promise.resolve({data:[],error:null});

export default async function Home({searchParams}:{searchParams:Promise<SearchParams>}) {
  const supabaseUrl=process.env.NEXT_PUBLIC_SUPABASE_URL||process.env.SUPABASE_URL||"";
  const supabaseKey=process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY||process.env.SUPABASE_ANON_KEY||"";
  if(!supabaseUrl||!supabaseKey)return <Dashboard configurationError="Система временно недоступна: не заданы параметры подключения."/>;
  const supabase=await createClient();
  // getClaims verifies the JWT against Supabase JWKS (cached by the SDK).
  // getUser always makes an additional network request to Auth on every
  // navigation, even though proxy.ts has already refreshed the session.
  const {data:claimsData}=await supabase.auth.getClaims();
  const claims=claimsData?.claims;
  if(!claims?.sub)return <AuthScreen supabaseUrl={supabaseUrl} supabaseKey={supabaseKey}/>;
  const appMetadata=(claims.app_metadata||{}) as Record<string,unknown>;
  if(appMetadata.must_change_password===true)return <PasswordChangeScreen supabaseUrl={supabaseUrl} supabaseKey={supabaseKey}/>;
  const user={id:claims.sub,email:typeof claims.email==="string"?claims.email:undefined};
  const params=await searchParams;
  const [{data:platformAdmin},{data:membershipData}]=await Promise.all([
    supabase.from("platform_admins").select("user_id").eq("user_id",user.id).maybeSingle(),
    supabase.from("memberships").select("organization_id,role,created_at,section_permissions,is_active,organizations(id,name,plan,subscription_status,subscription_expires_at)").eq("user_id",user.id).eq("is_active",true).order("created_at"),
  ]);
  const isPlatformAdmin=Boolean(platformAdmin);
  const memberships=(membershipData||[]) as MembershipRow[];
  const {data:allOrganizations}=isPlatformAdmin
    ?await supabase.from("organizations").select("id,name,plan,subscription_status,subscription_expires_at,created_at").order("name")
    :{data:[]};
  const workspaces=isPlatformAdmin
    ?(allOrganizations||[]).map(org=>({id:org.id,name:org.name,role:"platform_admin",plan:org.plan,subscription_status:org.subscription_status,section_permissions:[...sectionKeys]}))
    :memberships.filter(item=>item.is_active!==false).map(item=>{const org=related(item.organizations);return{id:item.organization_id,name:org?.name||"Организация",role:item.role,plan:org?.plan||"free",subscription_status:org?.subscription_status||"free",section_permissions:normalizePermissions(item.role,item.section_permissions)}});
  const selected=workspaces.find(org=>org.id===params.org)||workspaces[0];
  if(!selected)return <Dashboard userEmail={user.email} configurationError="Профиль создан, но рабочее пространство не найдено. Обратитесь к администратору."/>;

  const membership=memberships.find(item=>item.organization_id===selected.id);
  const role=isPlatformAdmin?"platform_admin":membership?.role||"member";
  const permissions=isPlatformAdmin||role==="owner"?[...sectionKeys]:normalizePermissions(role,membership?.section_permissions);
  const canAudit=isPlatformAdmin||role==="owner";
  const requested=params.section as Tab|undefined;
  const activeSection:Tab=requested==="admin"&&isPlatformAdmin?"admin":requested==="control"?"overview":requested==="audit"&&!canAudit?"overview":requested&&sectionKeys.includes(requested as SectionKey)&&permissions.includes(requested as SectionKey)?requested:"overview";
  const overview=activeSection==="overview";
  const needEmployees=(overview&&permissions.includes("employees"))||["employees","tmc","learning","billing"].includes(activeSection);
  const needMembers=overview||["tasks","team","audit","admin","incidents","locations"].includes(activeSection);
  const needLearning=(overview&&permissions.includes("learning"))||activeSection==="learning";
  const needVision=(overview&&permissions.includes("vision"))||["vision","control"].includes(activeSection);
  const needPayments=["billing","admin"].includes(activeSection);
  // The operational centre only needs deadline data. Loading full employee,
  // inventory, document, task and camera records here was inflating the SSR
  // payload and slowing every return to the main screen.
  const employeeColumns=activeSection==="employees"||activeSection==="tmc"?"*":activeSection==="learning"?"id,full_name,department":activeSection==="billing"?"id":"id,full_name,medical_exam_expiry,required_training_codes,training_records";
  const inventoryColumns=activeSection==="tmc"?"*":activeSection==="billing"?"id":"id,name,category,next_service_date";
  const ppeColumns=activeSection==="tmc"?"*":activeSection==="billing"?"id":"id,item_name,replacement_date";
  const documentColumns=activeSection==="documents"?"*":activeSection==="billing"?"id":"id,name,review_date,expires_at,is_perpetual";
  const taskColumns=["tasks","incidents"].includes(activeSection)?"*":"id,title,description,priority,status,assignee_id,due_date,source_type,source_id";

  // Resolve profiles as soon as memberships arrive, alongside other queries.
  const loadTeam=async()=>{
    const members=await (needMembers?supabase.from("memberships").select("organization_id,user_id,role,section_permissions,is_active,created_at").eq("organization_id",selected.id).order("created_at"):empty());
      const memberRows=(members.data||[]) as TeamMember[];
      const userIds=[...new Set(memberRows.map(item=>item.user_id))];
      const {data:profiles}=userIds.length?await supabase.from("profiles").select("id,full_name,email").in("id",userIds):{data:[]};
      const profileMap=new Map(((profiles||[]) as ProfileRow[]).map(profile=>[profile.id,profile]));
      const team=memberRows.map(item=>({...item,full_name:profileMap.get(item.user_id)?.full_name||null,email:profileMap.get(item.user_id)?.email||null}));
    return team;
  };
  const [employees,inventory,ppe,documents,tasks,taskEvidence,team,audit,paymentRequests,adminOrganizations,courses,questions,attempts,assignments,cameras,visionEvents,jobProfiles,notifications,trainingTypes,documentCategories,locations,incidents,locationInventory,locationIncidentCounts]=await Promise.all([
    needEmployees?supabase.from("employees").select(employeeColumns).eq("organization_id",selected.id).is("archived_at",null).order("full_name"):empty(),
    (overview&&permissions.includes("tmc"))||activeSection==="tmc"||activeSection==="billing"?supabase.from("inventory").select(inventoryColumns).eq("organization_id",selected.id).is("archived_at",null).order("name"):empty(),
    (overview&&permissions.includes("tmc"))||activeSection==="tmc"||activeSection==="billing"?supabase.from("ppe_issues").select(ppeColumns).eq("organization_id",selected.id).is("archived_at",null).order("replacement_date"):empty(),
    (overview&&permissions.includes("documents"))||activeSection==="documents"||activeSection==="billing"?supabase.from("documents").select(documentColumns).eq("organization_id",selected.id).is("archived_at",null).order("created_at",{ascending:false}):empty(),
    (overview&&permissions.includes("tasks"))||["tasks","incidents","control"].includes(activeSection)?supabase.from("tasks").select(taskColumns).eq("organization_id",selected.id).is("archived_at",null).order("due_date"):empty(),
    (["tasks","incidents"].includes(activeSection)||overview)&&permissions.includes("tasks")?supabase.from("evidence").select(activeSection!=="tasks"?"task_id":"id,task_id,storage_path,evidence_type,note,captured_at,captured_by,verified_at,verified_by").eq("organization_id",selected.id).not("task_id","is",null).order("captured_at",{ascending:false}):empty(),
    loadTeam(),
    activeSection==="audit"&&canAudit?supabase.from("audit_events").select("*").eq("organization_id",selected.id).order("created_at",{ascending:false}).limit(200):empty(),
    needPayments?supabase.from("payment_requests").select("id,organization_id,payment_reference,status,created_at,amount,billing_months,organizations(name,plan,subscription_status)").order("created_at",{ascending:false}).limit(isPlatformAdmin?100:10):empty(),
    Promise.resolve({data:activeSection==="admin"&&isPlatformAdmin?[...(allOrganizations||[])].reverse():[]}),
    activeSection==="learning"?supabase.from("learning_courses").select("*").eq("organization_id",selected.id).order("created_at",{ascending:false}):empty(),
    activeSection==="learning"?supabase.from("learning_questions").select("course_id").eq("organization_id",selected.id):empty(),
    activeSection==="learning"?supabase.from("learning_attempts").select("id,course_id,score,passed,completed_at").eq("organization_id",selected.id).order("completed_at",{ascending:false}).limit(30):empty(),
    needLearning?supabase.from("learning_assignments").select("id,course_id,employee_id,due_date,status,score,completed_at,employees(full_name,department),learning_courses(title,course_type)").eq("organization_id",selected.id).order("due_date"):empty(),
    activeSection==="vision"?supabase.from("vision_cameras").select("id,name,location,stream_url,status,zone_points,created_at").eq("organization_id",selected.id).order("created_at",{ascending:false}):empty(),
    needVision?supabase.from("vision_events").select("id,camera_id,event_type,status,confidence,notes,task_id,occurred_at,evidence_path").eq("organization_id",selected.id).order("occurred_at",{ascending:false}).limit(activeSection==="vision"?50:12):empty(),
    ["employees","positions"].includes(activeSection)?supabase.from("job_profiles").select("id,title,required_fields,required_training_codes,custom_training_name,custom_training_names").eq("organization_id",selected.id).order("title"):empty(),
    // Notifications are loaded after the section is interactive. They should
    // never hold up the critical navigation path.
    empty(),
    activeSection==="learning"?supabase.from("training_types").select("id,name,format,is_active").eq("organization_id",selected.id).order("name"):empty(),
    activeSection==="documents"?supabase.from("document_categories").select("id,name,is_active").eq("organization_id",selected.id).order("name"):empty(),
    ["locations","incidents","tmc"].includes(activeSection)?supabase.from("safety_locations").select("id,organization_id,parent_id,kind,name,address,description,responsible_id,archived_at").eq("organization_id",selected.id).is("archived_at",null).order("name"):empty(),
    ((overview||["incidents","tasks"].includes(activeSection))&&permissions.includes("incidents")||activeSection==="locations")?supabase.from("safety_incidents").select(activeSection==="tasks"?"id,contractor,title":overview?"id,title,status,category,severity,occurred_at":"*").eq("organization_id",selected.id).is("archived_at",null).order("occurred_at",{ascending:false}).limit(1000):empty(),
    activeSection==="locations"?supabase.from("inventory").select("id,location_id").eq("organization_id",selected.id).is("archived_at",null).not("location_id","is",null):empty(),
    activeSection==="locations"?supabase.from("safety_incidents").select("id,location_id").eq("organization_id",selected.id).is("archived_at",null).not("location_id","is",null):empty(),
  ]);







  let adminAccessUsers:AdminAccessUser[]=[];
  if(activeSection==="admin"&&isPlatformAdmin){
    const{data:accessRows}=await supabase.from("memberships").select("organization_id,user_id,role,is_active,created_at").order("created_at",{ascending:false});
    const ids=[...new Set((accessRows||[]).map(item=>item.user_id))];
    const{data:accessProfiles}=ids.length?await supabase.from("profiles").select("id,full_name,email").in("id",ids):{data:[]};
    const accessMap=new Map(((accessProfiles||[]) as ProfileRow[]).map(item=>[item.id,item])),orgMap=new Map((allOrganizations||[]).map(item=>[item.id,item.name]));
    adminAccessUsers=(accessRows||[]).map(item=>{const profile=accessMap.get(item.user_id);return{...item,organization_name:orgMap.get(item.organization_id)||item.organization_id,full_name:profile?.full_name,email:profile?.email}}) as AdminAccessUser[];
  }
  const questionCounts=new Map<string,number>();for(const question of questions.data||[])questionCounts.set(question.course_id,(questionCounts.get(question.course_id)||0)+1);
  const learningCourses=(courses.data||[]).map(course=>({...course,question_count:questionCounts.get(course.id)||0})) as LearningCourse[];
  const learningAssignments=(assignments.data||[]).map(item=>{const employee=related(item.employees);const course=related(item.learning_courses);return{id:item.id,course_id:item.course_id,employee_id:item.employee_id,due_date:item.due_date,status:item.status,score:item.score,completed_at:item.completed_at,employee_name:employee?.full_name,department:employee?.department,course_title:course?.title,course_type:course?.course_type}}) as LearningAssignment[];

  return <Dashboard key={`${selected.id}:${activeSection}:${params.focus||""}:${params.capture||""}`} focusId={params.focus} capture={params.capture==="1"} configurationError={tasks.error||incidents.error||taskEvidence.error?"Часть записей недоступна. Обновите страницу перед проверкой.":undefined} initialTab={activeSection} supabaseUrl={supabaseUrl} supabaseKey={supabaseKey} userEmail={user.email} userId={user.id}
    organizationId={selected.id} organizationName={selected.name} role={role} plan={selected.plan}
    isPlatformAdmin={isPlatformAdmin} workspaces={workspaces} sectionPermissions={permissions}
    kaspiPayUrl={process.env.NEXT_PUBLIC_KASPI_PAY_URL||""}
    paymentRequests={paymentRequests.data||[]} adminOrganizations={adminOrganizations.data||[]} adminAccessUsers={adminAccessUsers}
    tasks={(tasks.data||[]) as unknown as TaskItem[]} taskEvidence={(taskEvidence.data||[]) as unknown as TaskEvidence[]} members={team} auditEvents={(audit.data||[]) as AuditEvent[]}
    learningCourses={learningCourses} learningAttempts={(attempts.data||[]) as LearningAttempt[]} learningAssignments={learningAssignments}
    visionCameras={(cameras.data||[]) as VisionCamera[]} visionEvents={(visionEvents.data||[]) as VisionEvent[]}
    jobProfiles={(jobProfiles.data||[]) as JobProfile[]} notifications={(notifications.data||[]) as UserNotification[]}
    trainingTypes={trainingTypes.data||[]} documentCategories={documentCategories.data||[]}
    safetyLocations={(locations.data||[]) as SafetyLocation[]} safetyIncidents={(incidents.data||[]) as unknown as SafetyIncident[]}
    locationInventoryCounts={(locationInventory.data||[]).reduce<Record<string,number>>((result,item)=>{if(item.location_id)result[item.location_id]=(result[item.location_id]||0)+1;return result},{})}
    locationIncidentCounts={(locationIncidentCounts.data||[]).reduce<Record<string,number>>((result,item)=>{if(item.location_id)result[item.location_id]=(result[item.location_id]||0)+1;return result},{})}
    initialData={{employees:(employees.data||[]) as unknown as DashboardRow[],inventory:(inventory.data||[]) as unknown as DashboardRow[],ppe:(ppe.data||[]) as unknown as DashboardRow[],documents:(documents.data||[]) as unknown as DashboardRow[]}}/>;
}
