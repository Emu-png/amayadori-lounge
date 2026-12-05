// VR test harness: runs index.html in a real immersive WebXR session without a headset.
// - IWER (Meta's WebXR emulator) stands in for the Quest: head, controllers, buttons, immersive-ar (passthrough).
// - webxr-layers-polyfill provides projection / media layers like the Quest Browser (a quad's width/height from its centre, as on Quest).
// - A local PeerJS server and a mock of the Mac app (mac-app/renderer.js with a fake window.api and a painted canvas as the screen)
//   so pairing, Connect and all layouts run end to end.
const {chromium}=require('playwright');const fs=require('fs');
const {ExpressPeerServer}=require('peer');const express=require('express');const http=require('http');
const path=require('path');const NM=path.join(__dirname,'node_modules')+'/';const EMU=NM+'iwer/build/iwer.min.js';const R=path.join(__dirname,'..','..')+'/';
const SHIM=`(function(){const P=window.Peer;window.Peer=class extends P{constructor(id,o){if(id&&typeof id==='object'){o=id;id=undefined;}super(id,Object.assign({},o||{},{host:'127.0.0.1',port:9000,path:'/',secure:false,config:{iceServers:[]}}));}};window.__IP='203.0.113.7';})();`;
const MOCK=`window.__log=[];window.__asked=0;window.api={info:async()=>({host:'TestMac.local'}),sources:async()=>[{id:'screen:1:0',display:'1'},{id:'screen:2:0',display:'2'}].concat((window.__vd||[]).map(d=>({id:'screen:'+d+':0',display:d}))),vdisplays:async sz=>{window.__vdReq=sz;window.__vd=sz.map((_,i)=>String(91+i));return {ids:window.__vd};},vdisplaysStop:async()=>{window.__vd=[];window.__vdStops=(window.__vdStops||0)+1;},askPair:async n=>{window.__asked++;window.__askName=n;return true;},status:s=>window.__log.push(s.text),onCommand:f=>window.__cmd=f};
navigator.mediaDevices.getUserMedia=async c=>{const mw=c.video.mandatory.maxWidth;const cv=document.createElement('canvas');cv.width=mw>2560?5120:1280;cv.height=mw>2560?1440:800;const g=cv.getContext('2d');let t=0;setInterval(()=>{g.fillStyle='hsl('+(t++%360)+',60%,50%)';g.fillRect(0,0,1280,800);},33);window.__cons=(window.__cons||[]).concat([c]);return cv.captureStream(30);};`;
async function setup(){
 const app=express();const srv=http.createServer(app);app.use('/',ExpressPeerServer(srv,{path:'/'}));await new Promise(r=>srv.listen(9000,'127.0.0.1',r));
 const b=await chromium.launch({args:['--disable-features=WebRtcHideLocalIpsWithMdns,LocalNetworkAccessChecks,PrivateNetworkAccessChecks,BlockInsecurePrivateNetworkRequests','--autoplay-policy=no-user-gesture-required']});
 const route=async route=>{const u=route.request().url();let m;
  if(m=u.match(/three@0\.137\.5\/(.*)$/))return route.fulfill({body:fs.readFileSync(NM+'three/'+m[1]),contentType:'application/javascript'});
  if(m=u.match(/three-vrm@0\.6\.11\/(.*)$/))return route.fulfill({body:fs.readFileSync(NM+'@pixiv/three-vrm/'+m[1]),contentType:'application/javascript'});
  if(m=u.match(/peerjs@1\.5\.4\/(.*)$/))return route.fulfill({body:fs.readFileSync(NM+'peerjs/'+m[1]),contentType:'application/javascript'});
  if(u.startsWith('http://127.0.0.1:9000'))return route.continue();
  if(u.startsWith('https://local.test/')){const f=u.slice(19).split('?')[0]||'index.html';
    if(f==='shim.js')return route.fulfill({body:SHIM,contentType:'application/javascript'});
    if(f==='mac-app/mock.js')return route.fulfill({body:MOCK,contentType:'application/javascript'});
    if(f==='mac-app/node_modules/peerjs/dist/peerjs.min.js')return route.fulfill({body:fs.readFileSync(NM+'peerjs/dist/peerjs.min.js'),contentType:'application/javascript'});
    if(f==='mac-app/renderer.html'){let s=fs.readFileSync(R+f,'utf8').replace('<script src="renderer.js">','<script src="/shim.js"></script><script src="mock.js"></script><script src="renderer.js">').replace("connect-src *","connect-src * ws:");return route.fulfill({body:s,contentType:'text/html'});}
    if(f==='mac-app/renderer.js'){let s=fs.readFileSync(R+f,'utf8').replace('function publicIP() {','function publicIP() { if (window.__IP) return Promise.resolve(window.__IP);');return route.fulfill({body:s,contentType:'application/javascript'});}
    if(f==='xrlayers.js')return route.fulfill({body:fs.readFileSync(NM+'webxr-layers-polyfill/build/webxr-layers-polyfill.min.js'),contentType:'application/javascript'});
    if(f==='iwer.js')return route.fulfill({body:fs.readFileSync(EMU),contentType:'application/javascript'});
    if(f==='index.html'){let s=fs.readFileSync(R+f,'utf8');if(process.env.EMU!=='0')s=s.replace('<head>','<head><script src="/iwer.js"></script><script src="/xrlayers.js"></script><script>window.__dev=new IWER.XRDevice(Object.assign({},IWER.metaQuest3,{supportedFeatures:IWER.metaQuest3.supportedFeatures.concat(["layers"])}));__dev.installRuntime({forceInstall:true,polyfillLayers:false});new WebXRLayersPolyfill();__dev.stereoEnabled=false;__dev.position.set(0,1.6,0);</script>');
      s=s.replace(/(peerjs@1\.5\.4\/dist\/peerjs\.min\.js"><\/script>)/,'$1<script src="/shim.js"></script>');
      s=s.replace('function wsPubIP(){','function wsPubIP(){if(window.__IP)return Promise.resolve(window.__IP);');
      s=s.replace('async function macPoll(){if(!macPaired()||!renderer.xr.isPresenting)return;','async function macPoll(){if(!macPaired()||!(renderer.xr.isPresenting||window.__fakeXR))return;');
      s=s.replace('renderer.setAnimationLoop(tick);','Object.assign(window,{__MAC:MAC,__WORK:WORK,__WSS:WS_SAVE,macPair,macPoll,macConnect,macStop,wsStart,__wsVideo:wsVideo,__wsGroup:wsGroup,__macBtn:macBtn,__ltBar:ltBar,macStatusText,__LIGHT:LIGHT,LT_KEEP,ltRedraw,ltPlace,__scene:scene,__cam:camera,__R:renderer,__rig:rig,__setLoop:f=>renderer.setAnimationLoop(f),__tickRef:tick,__SCR:SCR,macSetMode,__XL:XL,smOpen,smClose,__SM:SM,__scrPill:scrPill,wsSetWidth,wsRayStart,__WSG:WSG,controllers,__SMROWS:SM_ROWS,HANDS,grips,__MACS:MAC_MODES,macMode,__ltStat:ltStat,macKeyboard});renderer.setAnimationLoop(tick);');
      return route.fulfill({body:s,contentType:'text/html'});}
    const fp=R+f;if(fs.existsSync(fp))return route.fulfill({body:fs.readFileSync(fp),contentType:'application/octet-stream'});}
  return route.abort();};
 const ctxM=await b.newContext(),ctxV=await b.newContext();await ctxM.route('**/*',route);await ctxV.route('**/*',route);
 const mac=await ctxM.newPage(),vr=await ctxV.newPage({viewport:{width:1000,height:1000}});
 const errs=[];mac.on('pageerror',e=>errs.push('mac:'+e.message));vr.on('pageerror',e=>errs.push('vr:'+e.message));vr.on('console',m=>{if(m.type()==='error'||m.type()==='warning')errs.push('vrc:'+m.text().slice(0,200));});
 await mac.goto('https://local.test/mac-app/renderer.html');await vr.goto('https://local.test/index.html');
 await mac.waitForFunction(()=>window.__amaShare&&window.__amaShare.st.server==='open',null,{timeout:30000});
 await vr.waitForFunction(()=>window.macPair,null,{timeout:60000});
 return {b,srv,mac,vr,errs};}
module.exports={setup};
