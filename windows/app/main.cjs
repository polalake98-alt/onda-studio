const {app,BrowserWindow,dialog,net,protocol,session}=require("electron");
const fs=require("node:fs"), path=require("node:path");
const {pathToFileURL}=require("node:url");
const data=fs.readFileSync(path.join(process.resourcesPath,"onda-data.txt"),"utf16le").replace(/^\uFEFF/,"").trim();
if (!/^[a-z]:\\/i.test(data) || /^c:/i.test(data) || !fs.existsSync(path.join(data,".onda-storage"))) {
  app.whenReady().then(()=>{dialog.showErrorBox("Onda Studio","Conecte o disco que contém a pasta de dados.");app.quit()});
} else start();
function start(){
  const profile=path.join(data,"Perfil"), cache=path.join(data,"Cache"), saves=path.join(data,"Exportações");
  for(const dir of [profile,cache,saves]) fs.mkdirSync(dir,{recursive:true});
  app.setPath("userData",profile);
  app.setPath("sessionData",profile);
  app.setAppLogsPath(path.join(data,"Logs"));
  app.commandLine.appendSwitch("disk-cache-dir",cache);
  app.commandLine.appendSwitch("disable-crash-reporter");
  protocol.registerSchemesAsPrivileged([{scheme:"onda",privileges:{standard:true,secure:true,supportFetchAPI:true,stream:true}}]);
  if(!app.requestSingleInstanceLock()){app.quit();return}
  app.whenReady().then(()=>{
    const renderer=path.join(__dirname,"renderer");
    const trusted=url=>typeof url==="string"&&url.startsWith("onda://studio/");
    protocol.handle("onda",request=>{
      const url=new URL(request.url), file=path.resolve(renderer,"."+decodeURIComponent(url.pathname));
      return url.host==="studio" && file.startsWith(renderer+path.sep)
        ? net.fetch(pathToFileURL(file).href) : new Response(null,{status:404});
    });
    session.defaultSession.setPermissionCheckHandler((_c,p,o,d)=>p==="media"&&(o==="onda://studio"||trusted(o))&&d.mediaType==="audio");
    session.defaultSession.setPermissionRequestHandler((c,p,done,d)=>done(p==="media"&&trusted(c.getURL())&&d.mediaTypes?.includes("audio")&&!d.mediaTypes.includes("video")));
    session.defaultSession.on("will-download",(_e,item)=>item.setSaveDialogOptions({defaultPath:path.join(saves,path.basename(item.getFilename()))}));
    const win=new BrowserWindow({width:1240,height:850,minWidth:420,minHeight:540,autoHideMenuBar:true,backgroundColor:"#101116",
      webPreferences:{sandbox:true,contextIsolation:true}});
    win.webContents.on("will-navigate",(e,url)=>{if(!trusted(url))e.preventDefault()});
    win.webContents.setWindowOpenHandler(()=>({action:"deny"}));
    app.on("second-instance",()=>{if(win.isMinimized())win.restore();win.focus()});
    win.loadURL("onda://studio/index.html");
  });
}
app.on("window-all-closed",()=>app.quit());
