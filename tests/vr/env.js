// 環境ボタン（Vision Pro 風）: 画面の左の丸いボタンを押すと選択肢が開き、パススルー → カフェ → バー → パススルー と切り替わるか確認
const {setup}=require('./harness');
(async()=>{const {b,srv,mac,vr,errs}=await setup();
 await vr.evaluate(()=>macPair());await vr.waitForFunction(()=>window.__WSS.mac,null,{timeout:30000});await vr.waitForTimeout(800);
 await vr.click('#ltbtn');await vr.waitForFunction(()=>__R.xr.isPresenting,null,{timeout:20000});
 await vr.addStyleTag({content:'body *{visibility:hidden!important} canvas{visibility:visible!important} body{background:#6b6258!important}'});
 await vr.waitForTimeout(1500);
 console.log('before the PC screen (Connect step): button shown',await vr.evaluate(()=>__env.group.visible),'(should be false)');
 await vr.screenshot({path:'emu_env0.png'});
 for(let i=0;i<60&&!(await vr.evaluate(()=>__MAC.ready));i++)await vr.waitForTimeout(500);
 const mode=process.argv[2]||'mirror';
 await vr.evaluate(m=>{macSetMode(m);macConnect();},mode);
 await vr.waitForFunction(()=>__WORK.live&&!__MAC.wait&&__wsVideo.videoWidth>0,null,{timeout:30000});await vr.waitForTimeout(2000);
 const aim=async()=>vr.evaluate(()=>{const c=__cam.getWorldPosition(new THREE.Vector3()),t=__env.group.getWorldPosition(new THREE.Vector3()).lerp(__wsGroup.getWorldPosition(new THREE.Vector3()),.6);const P=__cam.parent;P.updateMatrixWorld(true);P.worldToLocal(c);P.worldToLocal(t);const m=new THREE.Matrix4().lookAt(c,t,new THREE.Vector3(0,1,0));const q=new THREE.Quaternion().setFromRotationMatrix(m);__dev.quaternion.set(q.x,q.y,q.z,q.w);});
 const pointAt=async(i)=>vr.evaluate(async(i)=>{const o=i<0?__env.icon.mesh:__env.items[i].mesh;o.updateMatrixWorld(true);const t=__cam.parent.worldToLocal(o.getWorldPosition(new THREE.Vector3()));const p=new THREE.Vector3(.18,1.35,-.15);
   const C=__dev.controllers.right;C.position.set(p.x,p.y,p.z);const m=new THREE.Matrix4().lookAt(p,t,new THREE.Vector3(0,1,0));const q=new THREE.Quaternion().setFromRotationMatrix(m);C.quaternion.set(q.x,q.y,q.z,q.w);
   await new Promise(r=>setTimeout(r,2000));const hov=controllers.map(c=>c.userData.hover?(c.userData.hover.mesh===o?'TARGET':'other'):null);
   C.updateButtonValue('trigger',1);await new Promise(r=>setTimeout(r,1500));C.updateButtonValue('trigger',0);await new Promise(r=>setTimeout(r,1500));return hov;},i);
 const state=()=>vr.evaluate(()=>({open:__env.pop.visible,cur:__env.cur(),light:__LIGHT.on,vis:__env.group.visible,live:__WORK.live,scrVis:__wsGroup.visible}));
 await aim();await vr.waitForTimeout(600);await vr.screenshot({path:'emu_env1.png'});console.log('start',await state());
 for(const [i,n] of [[1,'cafe'],[2,'bar'],[0,'pt']]){const hb=await pointAt(-1);if(!hb[1])console.log('  ray hits:',await vr.evaluate(()=>{const c=controllers[1];c.updateMatrixWorld(true);const o=c.getWorldPosition(new THREE.Vector3()),t=__env.icon.mesh.getWorldPosition(new THREE.Vector3());const rc=new THREE.Raycaster(o,t.clone().sub(o).normalize());return JSON.stringify({d:+o.distanceTo(t).toFixed(2),iconVis:__env.icon.mesh.visible,hits:rc.intersectObjects(__scene.children,true).slice(0,5).map(h=>[h.object.name||h.object.type,h.object.renderOrder,+h.distance.toFixed(2)])});}));console.log('press button',hb,'open:',await vr.evaluate(()=>__env.pop.visible));if(n==='cafe'){await vr.waitForTimeout(400);await vr.screenshot({path:'emu_env_open.png'});}console.log('press',n,await pointAt(i));await vr.waitForFunction(n=>__env.cur()===n,n,{timeout:40000}).catch(()=>console.log('  TIMEOUT'));await vr.waitForTimeout(2500);await aim();await vr.waitForTimeout(500);console.log(' ->',await state());await vr.screenshot({path:'emu_env_'+n+'.png'});}
 console.log('errors',errs.filter(e=>!/hand model|Failed to fetch|GPU stall|ERR_FAILED|no video/.test(e)).slice(0,10));
 await b.close();srv.close();process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
