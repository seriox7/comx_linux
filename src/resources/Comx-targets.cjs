"use strict";
const fs=require('node:fs'),path=require('node:path'),os=require('node:os');
function cleanValue(value){let text=typeof value==='string'?value.trim():'';if(text.length>1&&((text[0]==='"'&&text.at(-1)==='"')||(text[0]==="'"&&text.at(-1)==="'")))text=text.slice(1,-1).trim();return text;}
function isProfileName(value){return typeof value==='string'&&value.length>0&&value===value.trim()&&value!=='.'&&value!=='..'&&!/[\\/:*?"<>|\u0000-\u001f]/.test(value)&&!/[. ]$/.test(value);}
function readJSON(file){return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));}
function listProfiles(home){
 const root=path.join(home,'profiles');if(!fs.existsSync(root))return [];
 return fs.readdirSync(root,{withFileTypes:true}).filter(e=>{
  if(!e.isDirectory()||e.isSymbolicLink()||e.name==='node_modules'||!isProfileName(e.name))return false;
  const dir=path.join(root,e.name);if(!fs.existsSync(path.join(dir,'package.json')))return false;
  if(['cordis.yml','cordis.patch.yml'].some(n=>fs.existsSync(path.join(dir,n))))return true;
  try{return !!readJSON(path.join(dir,'package.json')).dsh?.profile;}catch{return false;}
 }).map(e=>e.name).sort();
}
function normalizeHome(value){
 const full=path.resolve(cleanValue(value));
 // The picker may receive a home, its profiles directory, or one profile.
 if(path.basename(full).toLowerCase()==='profiles'&&fs.existsSync(full))return path.dirname(full);
 if(path.basename(path.dirname(full)).toLowerCase()==='profiles'&&fs.existsSync(path.join(full,'package.json')))return path.dirname(path.dirname(full));
 return full;
}
function resolveTarget({home,env=process.env,homedir=os.homedir(),savedHome}={}){
 for(const [source,value]of [['argument',home],['COMX_DSH_HOME',env.COMX_DSH_HOME],['DSH_HOME',env.DSH_HOME],['saved',savedHome]]){
  const clean=cleanValue(value);if(clean){const selected=normalizeHome(clean);return{home:selected,source,profiles:listProfiles(selected)};}
 }
 const candidates=[homedir,env.USERPROFILE,env.HOME].map(cleanValue).filter(Boolean).map(dir=>path.resolve(dir,'.dsh'));
 const unique=[...new Set(candidates)];const initialized=unique.filter(dir=>listProfiles(dir).length);
 if(initialized.length>1)throw Error('检测到多个 DSH 目录，请在界面选择目标目录，或设置环境变量 COMX_DSH_HOME / DSH_HOME。');
 const selected=initialized[0]||unique[0]||path.join(os.homedir(),'.dsh');
 return{home:selected,source:initialized.length?'detected':'default',profiles:listProfiles(selected)};
}
function normalizeProfile(value,home){
 let name=cleanValue(value);
 if(path.isAbsolute(name)){
  const rel=path.relative(path.join(home,'profiles'),name);
  if(!rel||rel.startsWith('..')||path.isAbsolute(rel)||rel.includes(path.sep))throw Error('profile 路径必须直接位于当前 DSH 目录的 profiles 下。');
  name=rel;
 }
 if(!isProfileName(name))throw Error('无效 profile 名称：'+JSON.stringify(name.slice(0,120))+'；请选择 profiles 下的单个目录名。');
 const actual=listProfiles(home).find(p=>process.platform==='win32'?p.toLowerCase()===name.toLowerCase():p===name);
 return actual||name;
}
function selectProfiles({home,explicit,env=process.env,previous=[],action='install',log=()=>{}}){
 const available=listProfiles(home);
 const strong=cleanValue(explicit)||cleanValue(env.COMX_DSH_PROFILE);
 if(strong)return [normalizeProfile(strong,home)];
 if(action!=='install'&&previous.length)return previous.map(p=>normalizeProfile(p,home));
 const hint=cleanValue(env.DSH_PROFILE);
 if(hint){
  try{const name=normalizeProfile(hint,home);if(available.includes(name))return[name];}catch{}
  log('已忽略无法匹配当前目录的 DSH_PROFILE 环境值，改用实际检测到的 profile。');
 }
 if(!available.length)throw Error('未找到已初始化的宿主 profile。已检查：'+path.join(home,'profiles')+'；请先用同一系统账号打开一次 DSH 完成初始化（Linux 可运行 dsh web），或在 Comx 中选择实际 DSH 数据目录（不是软件 resources 目录）。未创建或覆盖宿主配置。');
 return available;
}
module.exports={cleanValue,isProfileName,readJSON,listProfiles,normalizeHome,resolveTarget,normalizeProfile,selectProfiles};
