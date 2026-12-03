#include <winsock2.h>
#include "prerequisite_runtime.h"
#include <iostream>
#include <thread>
#include <tlhelp32.h>
#include <userenv.h>
using namespace prerequisite;
namespace fs=std::filesystem;
static void require(bool b,const char* what){if(!b)throw std::runtime_error(what);}
static Json declared(){return {
 {"version",1},{"id","surface-data"},{"store",{{"knownFolder","localAppData"},{"child","SurfaceData"},{"schema","surface-store"},{"version",1},{"compatibility","cpu-one"}}},
 {"texts",{{"title","Install prerequisites"},{"status","Choose a local archive. It stays on this computer."},{"fileLabel","Surface archive"},{"chooseLabel","Choose file..."}}},{"accept",{".zip"}},
 {"check",{{"version",1},{"program","fixture.exe"},{"cwd","."},{"args",Json::array({"normal",{{"capability","user-store"}}})}}},
 {"install",{{"version",1},{"program","fixture.exe"},{"cwd","."},{"args",Json::array({"normal",{{"capability","input-file"}},{{"capability","user-store"}},{{"capability","scratch"}}})}}},
 {"limits",{{"archiveBytes",268435456},{"memoryBytes",134217728},{"scratchBytes",805306368},{"storeBytes",134217728},{"checkMs",30000},{"installMs",120000}}}};}
int wmain(int argc,wchar_t**argv){
 try{
  if(argc==3 && std::wstring(argv[1])==L"--owner-death") {
    Operation value;value.packageRoot=fs::path(argv[2])/L"package";auto b=readFile(value.packageRoot/L"fixture.exe",128*1024*1024);value.packageInventory=Json::array({{{"file","fixture.exe"},{"sha256",hash(b)}}});value.declaration=declared();value.declaration["check"]["args"][0]="hang";value.scratch=fs::path(argv[2])/L"dead";
    std::thread killer([]{Sleep(1500);ExitProcess(0);});std::atomic<bool> no=false;run(value,no);killer.join();return 8;
  }
  require(argc==2,"supply a task-owned output folder");fs::path parent=argv[1];fs::create_directories(parent);auto root=parent/wide(randomId().substr(0,16));fs::create_directory(root);
  struct Cleanup{fs::path p;~Cleanup(){std::error_code e;fs::remove_all(p,e);}}cleanup{root};
  wchar_t executable[32768];GetModuleFileNameW(nullptr,executable,32768);auto worker=fs::path(executable).parent_path()/L"prerequisite-fixture.exe";
  fs::create_directory(root/L"package");auto tool=readFile(worker,128*1024*1024);writeFile(root/L"package/fixture.exe",tool);
  Operation op;op.packageRoot=root/L"package";op.declaration=declared();op.packageInventory=Json::array({{{"file","fixture.exe"},{"sha256",hash(tool)}}});std::atomic<bool> cancel=false;
  auto perform=[&](Operation value){value.scratch=root/wide(randomId().substr(0,16));return run(value,cancel);};
  int count=0;
  auto rejects=[&](Operation value,const char* what){bool refused=false;try{perform(value);}catch(const std::exception&){refused=true;}require(refused,what);++count;};
  auto invalid=op;invalid.declaration["unknown"]=true;rejects(invalid,"unknown declaration");
  invalid=op;invalid.declaration["check"]["program"]="../fixture.exe";rejects(invalid,"unsafe tool");
  invalid=op;invalid.packageInventory[0]["sha256"]=std::string(64,'0');rejects(invalid,"changed tool");
  invalid=op;invalid.declaration["check"]["args"][0]="path/to/tool";rejects(invalid,"non-scalar literal");
  invalid=op;invalid.declaration["version"]=2;rejects(invalid,"unsupported version");
  std::cout<<"starting real restricted process checks"<<std::endl;
  auto missing=perform(op);require(missing.terminal["state"]=="missing","missing store");++count;
  auto valid=op;valid.store["surface.dat"]=Bytes{'s','u','r','f','a','c','e','-','v','1'};require(perform(valid).terminal["state"]=="available","valid snapshot");++count;
  valid.store["surface.dat"][0]='x';require(perform(valid).terminal["state"]=="invalid","domain rejection");++count;
  auto install=op;install.install=true;auto candidate=perform(install);require(candidate.terminal["state"]=="candidate"&&candidate.candidate.count("surface.dat"),"candidate broker");++count;
  for(auto mode:{"foreign","eof","duplicate","flood","memory","oversized"}){auto test=op;test.declaration["check"]["args"][0]=mode;test.declaration["limits"]["checkMs"]=3000;rejects(test,mode);}
  for(auto mode:{"traversal","replay","disk"}){auto test=install;test.declaration["install"]["args"][0]=mode;test.declaration["limits"]["storeBytes"]=32;rejects(test,mode);}
  auto tooLarge=install;tooLarge.declaration["limits"]["archiveBytes"]=1;tooLarge.input=Bytes{1,2};rejects(tooLarge,"oversized archive");
  std::cout<<"descendant probe"<<std::endl;auto spawn=op;spawn.declaration["check"]["args"][0]="descendant";require(perform(spawn).terminal["state"]=="failed","descendant denied");++count;
  std::cout<<"handle probe"<<std::endl;SECURITY_ATTRIBUTES inherited{sizeof(inherited),nullptr,TRUE};Handle secret(CreateEventW(&inherited,TRUE,FALSE,nullptr));auto handles=op;handles.declaration["check"]["args"]=Json::array({"handles",std::to_string(reinterpret_cast<uintptr_t>(secret.value)),{{"capability","user-store"}}});require(perform(handles).terminal["state"]=="failed","unapproved handle denied");++count;
  auto escaped=op;escaped.declaration["check"]["args"][0]="escape";require(perform(escaped).terminal["state"]=="failed","filesystem and registry containment");++count;
  WSADATA sockets{};require(!WSAStartup(MAKEWORD(2,2),&sockets),"socket setup");SOCKET server=socket(AF_INET,SOCK_STREAM,IPPROTO_TCP);sockaddr_in address{};address.sin_family=AF_INET;address.sin_addr.s_addr=htonl(INADDR_LOOPBACK);require(!bind(server,reinterpret_cast<sockaddr*>(&address),sizeof(address))&&!listen(server,1),"listener");int addressBytes=sizeof(address);getsockname(server,reinterpret_cast<sockaddr*>(&address),&addressBytes);
  auto network=op;network.declaration["check"]["args"]=Json::array({"network",std::to_string(ntohs(address.sin_port)),{{"capability","user-store"}}});
  auto networkResult=perform(network);closesocket(server);WSACleanup();require(networkResult.terminal["state"]=="failed","OS network denial");++count;
  auto timeout=op;timeout.declaration["check"]["args"][0]="hang";timeout.declaration["limits"]["checkMs"]=100;rejects(timeout,"wall deadline");
  auto cancelled=op;cancelled.declaration["check"]["args"][0]="hang";std::thread stopper([&]{Sleep(100);cancel=true;});rejects(cancelled,"cancellation");stopper.join();cancel=false;
  require(std::distance(fs::directory_iterator(root),fs::directory_iterator())==1,"owned operation scratch cleaned");
  std::wstring deathCommand=L"\""+std::wstring(executable)+L"\" --owner-death \""+root.wstring()+L"\"";STARTUPINFOW start{};start.cb=sizeof(start);PROCESS_INFORMATION death{};require(CreateProcessW(executable,deathCommand.data(),nullptr,nullptr,FALSE,CREATE_NO_WINDOW,nullptr,nullptr,&start,&death)!=FALSE,"owner death launch");Handle deadProcess(death.hProcess),deadThread(death.hThread);require(WaitForSingleObject(deadProcess.value,10000)==WAIT_OBJECT_0,"owner death bounded");Sleep(200);
  Handle processes(CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0));PROCESSENTRY32W entry{};entry.dwSize=sizeof(entry);
  if(Process32FirstW(processes.value,&entry))do{if(std::wstring(entry.szExeFile)!=L"fixture.exe")continue;Handle child(OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,FALSE,entry.th32ProcessID));wchar_t path[32768];DWORD size=32768;if(child&&QueryFullProcessImageNameW(child.value,0,path,&size))require(std::wstring(path).find((root/L"dead").make_preferred().wstring())==std::wstring::npos,"job killed on owner death");}while(Process32NextW(processes.value,&entry));
  auto profile=readFile(root/L"dead/sandbox-profile",128);std::string profileName(profile.begin(),profile.end());require(profileName.rfind("LocalOperation",0)==0&&profileName.size()==46,"owned profile marker");require(SUCCEEDED(DeleteAppContainerProfile(wide(profileName).c_str())),"dead profile cleanup");fs::remove_all(root/L"dead");++count;
  std::cout<<"prerequisite native: "<<count<<" cases passed"<<std::endl;return 0;
 }catch(const std::exception&e){std::cerr<<"prerequisite native failed: "<<e.what()<<std::endl;return 1;}
}
