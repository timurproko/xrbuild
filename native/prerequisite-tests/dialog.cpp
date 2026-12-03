#include "prerequisite_dialog.h"
#include "include/cef_app.h"
#include "include/cef_command_line.h"
#include <iostream>
#include <thread>
using namespace prerequisite;
class App:public CefApp,public CefRenderProcessHandler,public CefBrowserProcessHandler {
 public:
  CefRefPtr<CefBrowserProcessHandler>GetBrowserProcessHandler()override{return this;}
  CefRefPtr<CefRenderProcessHandler>GetRenderProcessHandler()override{return this;}
  void OnBrowserCreated(CefRefPtr<CefBrowser>b,CefRefPtr<CefDictionaryValue>extra)override{dialogBrowserCreated(b,extra);}
  void OnBrowserDestroyed(CefRefPtr<CefBrowser>b)override{dialogBrowserDestroyed(b);}
  void OnContextCreated(CefRefPtr<CefBrowser>b,CefRefPtr<CefFrame>f,CefRefPtr<CefV8Context>c)override{dialogContextCreated(b,f,c);}
  void OnBeforeCommandLineProcessing(const CefString&,CefRefPtr<CefCommandLine>line)override{line->AppendSwitch("disable-gpu");line->AppendSwitch("no-proxy-server");}
  IMPLEMENT_REFCOUNTING(App);
};
static void require(bool b,const char* why){if(!b)throw std::runtime_error(why);}
int wmain(int argc,wchar_t**argv){
  CefMainArgs args(GetModuleHandleW(nullptr));CefRefPtr<App>app=new App;
  int sub=CefExecuteProcess(args,app,nullptr);if(sub>=0)return sub;
  if(argc!=2)return 2;
  HANDLE lifetime=CreateJobObjectW(nullptr,nullptr);JOBOBJECT_EXTENDED_LIMIT_INFORMATION lifetimeLimits{};lifetimeLimits.BasicLimitInformation.LimitFlags=JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE;if(!lifetime||!SetInformationJobObject(lifetime,JobObjectExtendedLimitInformation,&lifetimeLimits,sizeof(lifetimeLimits))||!AssignProcessToJobObject(lifetime,GetCurrentProcess()))return 4; // held until process exit
  auto bytes=readFile(argv[1],1048576);auto config=Json::parse(bytes);auto root=std::filesystem::path(wide(config.at("root")));
  CefSettings settings;settings.no_sandbox=true;CefString(&settings.root_cache_path)=(root/L"cef-cache").wstring();CefString(&settings.log_file)=(root/L"cef.log").wstring();settings.log_severity=LOGSEVERITY_WARNING;
  if(!CefInitialize(args,settings,app,nullptr))return 3;
  int exit=0;Dialog dialog;std::thread job;std::atomic<bool>cancel=false;bool hidden=false,installed=false;
  try{
    require(dialog.open(nullptr,root/L"runtime",config.at("prerequisite"),config.value("theme","light"),[&](Bytes input,auto progress,auto done){require(input==Bytes{'n','e','u','t','r','a','l'},"native selected bytes");installed=true;job=std::thread([&,progress,done]{progress({{"step","converting"},{"percent",50}});Sleep(200);done({{"state",cancel?"cancelled":"available"}});});},[&]{cancel=true;},[&]{hidden=true;}),"open trusted dialog");
    auto wait=[&](auto condition){auto start=GetTickCount64();while(GetTickCount64()-start<10000){CefDoMessageLoopWork();dialog.pump();MSG message;while(PeekMessageW(&message,nullptr,0,0,PM_REMOVE)){TranslateMessage(&message);DispatchMessageW(&message);}if(condition())return;Sleep(5);}throw std::runtime_error("dialog fixture timeout");};
    wait([&]{dialog.testExecute("if(document.querySelector('dialog[open]'))__localPrerequisiteSend(JSON.stringify({id:1,action:'test',value:{ready:true,text:document.body.innerText}}))");return dialog.testResult().is_object();});
    std::cout<<"shared view ready"<<std::endl;
    require(dialog.testResult().at("text").get<std::string>().find("Install prerequisites")!=std::string::npos,"shared dialog rendered");
    std::string action=config.value("action","install");
    require(dialog.testResult().at("text").get<std::string>().find("XR Build")==std::string::npos,"neutral visible text");
    if(action=="navigated") {
      dialog.testNavigate();wait([&]{return dialog.closed();});require(hidden&&!installed,"navigation revokes transport");
    }else if(action=="security") {
      dialog.testExecute("(async()=>{let blocked=false;try{await fetch('https://foreign.invalid/input')}catch{blocked=true};__localPrerequisiteSend(JSON.stringify({id:9,action:'test',value:{blocked,one:document.querySelectorAll('dialog').length,appBridge:typeof __APP_HOST__}}))})()");
      wait([&]{return dialog.testResult().value("blocked",false);});require(dialog.testResult().at("one")==1&&dialog.testResult().at("appBridge")=="undefined","isolated local view only");
    }else if(action=="closed") {
      dialog.testExecute("document.querySelector('dialog').dispatchEvent(new Event('cancel',{cancelable:true}))");wait([&]{return dialog.closed();});require(hidden&&!cancel&&!installed,"Escape hides without cancellation");
    }else{
      dialog.testExecute("[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Choose file')).click()");wait([&]{return dialog.testPicker()!=nullptr;});
      std::cout<<"picker ready"<<std::endl;auto pickerReadyAt=GetTickCount64();wait([&]{return GetTickCount64()-pickerReadyAt>500;});HWND picker=dialog.testPicker();HWND combo=GetDlgItem(picker,1148);HWND edit=combo?FindWindowExW(combo,nullptr,L"Edit",nullptr):nullptr;if(!edit){EnumChildWindows(picker,[](HWND window,LPARAM value)->BOOL{wchar_t name[128];GetClassNameW(window,name,128);if(std::wstring(name)==L"Edit"&&GetDlgCtrlID(window)==1148){*reinterpret_cast<HWND*>(value)=window;return FALSE;}return TRUE;},reinterpret_cast<LPARAM>(&edit));}require(edit!=nullptr,"native filename edit");auto input=(root/L"input.zip").make_preferred().wstring();SetWindowTextW(edit,input.c_str());PostMessageW(GetDlgItem(picker,action=="choose-cancelled"?IDCANCEL:IDOK),BM_CLICK,0,0);
      if(action=="choose-cancelled"||action=="oversized") {
        wait([&]{return dialog.testPicker()==nullptr;});dialog.testExecute("__localPrerequisiteSend(JSON.stringify({id:11,action:'test',value:{empty:document.querySelector('[data-setup-install]').disabled}}))");wait([&]{return dialog.testResult().value("empty",false);});require(!installed&&!cancel,"cancelled or oversized selection grants no install");
      } else {
      std::cout<<"picker choice posted"<<std::endl;dialog.testExecute("globalThis.__chosen=false");wait([&]{dialog.testExecute("if(document.body.innerText.includes('input.zip'))__localPrerequisiteSend(JSON.stringify({id:2,action:'test',value:{chosen:true}}))");return dialog.testResult().value("chosen",false);});
      std::cout<<"native choice delivered"<<std::endl;dialog.testExecute("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Install').click()");wait([&]{return installed;});
      if(action=="cancelled")dialog.testExecute("[...document.querySelectorAll('button')].find(b=>b.textContent.trim()==='Cancel').click()");
      if(action=="hidden")dialog.testExecute("document.querySelector('[data-setup-x]').click()");
      if(action=="hidden"){wait([&]{return dialog.closed();});require(hidden&&!cancel,"hidden job remains owned");}
      else {
        wait([&]{dialog.testExecute("if(document.body.innerText.includes('Prerequisites are ready.')||document.body.innerText.includes('Install cancelled.'))__localPrerequisiteSend(JSON.stringify({id:3,action:'test',value:{text:document.body.innerText,fileDisplay:getComputedStyle(document.querySelector('[data-setup-file]')).display}}))");return dialog.testResult().value("text","").find(action=="cancelled"?"Install cancelled.":"Prerequisites are ready.")!=std::string::npos;});
        require(cancel==(action=="cancelled"),"Cancel distinguished from hide");if(action!="cancelled")require(dialog.testResult().at("fileDisplay")=="none","Done hides entire file row");
      }
      }
    }
    std::cout<<"native shared dialog "<<action<<": passed"<<std::endl;
  }catch(const std::exception&e){std::cerr<<e.what()<<std::endl;exit=1;}
  std::cout<<"fixture closing"<<std::endl;dialog.close();if(job.joinable())job.join();for(int i=0;i<200;++i){CefDoMessageLoopWork();Sleep(5);}app=nullptr;CefShutdown();return exit;
}
