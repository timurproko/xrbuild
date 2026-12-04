#pragma once
// Document-local socket adapter for older SDKs. Only this inert address is
// intercepted; ordinary WebSockets and browser security policy remain native.
inline constexpr char kPageChannelAddress[] = "wss://app-channel.invalid/";
inline constexpr char kPageChannelCompat[] = R"JS(
(()=>{
  const host=globalThis.__APP_HOST__, Original=globalThis.WebSocket;
  if(!host?.channelListen || !Original) return;
  for(const key of ['__APP_HAND_POLICY__','__XRB_HAND_POLICY__'])Object.defineProperty(globalThis,key,{get:()=> 'native',set:()=>{},configurable:false});
  class PageSocket extends EventTarget {
    constructor(){super();this.url='wss://app-channel.invalid/';this.readyState=0;this.binaryType='arraybuffer';this.bufferedAmount=0;this.protocol='';this.extensions='';this.queue=new Map();setTimeout(()=>{if(this.readyState!==3)this.subscription=host.channelListen(reply=>this.receive(reply));},0);}
    event(name,data){const e=name==='message'?new MessageEvent(name,{data}):new Event(name);this.dispatchEvent(e);this['on'+name]?.(e);}
    close(){if(this.readyState===3)return;this.readyState=3;clearTimeout(this.deadline);if(this.subscription!==undefined){try{host.channelUnlisten(this.subscription);}catch{}}this.queue.clear();this.event('close');}
    send(data){
      if(this.readyState!==1)throw new DOMException('Channel is not open','InvalidStateError');
      if(ArrayBuffer.isView(data))data=data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength);
      if(!(data instanceof ArrayBuffer)||data.byteLength<16||data.byteLength>16400)throw new TypeError('Invalid channel frame');
      const bytes=new Uint8Array(data);let key=String(bytes[0]);
      if(bytes[0]===106){try{const j=JSON.parse(new TextDecoder().decode(bytes.subarray(16)));key+=':'+j.op+':'+(j.topic??'watch');}catch{return;}}
      if(this.queue.has(key)||this.queue.size<136)this.queue.set(key,data.slice(0));
      queueMicrotask(()=>this.flush());
    }
    flush(){
      if(this.readyState===3||this.inflight||!this.queue.size)return;
      try{
        if(!host.channelActive())throw new Error('Page channel retired');
        const frames=[];let size=0;
        for(const [key,frame] of this.queue){const encoded=btoa(String.fromCharCode(...new Uint8Array(frame)));if(frames.length>=8||size+encoded.length>30000)break;frames.push(encoded);size+=encoded.length;this.queue.delete(key);}
        this.inflight=true;this.deadline=setTimeout(()=>{this.event('error');this.close();},2000);
        host.channelRequest('/channel',JSON.stringify({epoch:'channel',frames}),reply=>{
          if(this.readyState===3)return;clearTimeout(this.deadline);this.inflight=false;this.receive(reply);this.flush();
        });
      }catch{this.event('error');this.close();}
    }
    receive(reply){
      if(this.readyState===3)return;
      try{
        if(!host.channelActive()||reply.status!==200||!(reply.body instanceof ArrayBuffer)||reply.body.byteLength<4||reply.body.byteLength>16777216)throw new Error('Invalid channel batch');
        const view=new DataView(reply.body),count=view.getUint32(0,true),messages=[];let at=4;
        if(count>128)throw new Error('Invalid channel batch');
        for(let i=0;i<count;i++){if(at+4>view.byteLength)throw new Error('Invalid channel batch');const n=view.getUint32(at,true);at+=4;if(n<16||at+n>view.byteLength)throw new Error('Invalid channel batch');messages.push(reply.body.slice(at,at+n));at+=n;}
        if(at!==view.byteLength)throw new Error('Invalid channel batch');
        if(this.readyState===0){this.readyState=1;this.event('open');}
        for(const data of messages)this.event('message',data);
      }catch{this.event('error');this.close();}
    }
  }
  function Socket(url,protocols){if(!new.target)throw new TypeError('WebSocket requires new');return String(url)==='wss://app-channel.invalid/'?new PageSocket():protocols===undefined?new Original(url):new Original(url,protocols);}
  Object.setPrototypeOf(Socket,Original);Socket.prototype=Original.prototype;
  Object.defineProperty(Socket,Symbol.hasInstance,{value:value=>value instanceof PageSocket||value instanceof Original});
  globalThis.WebSocket=Socket;
})()
)JS";
