const {setup}=require('./harness');
(async()=>{const {b,srv,mac,vr,errs}=await setup();
 await vr.evaluate(()=>macPair());await vr.waitForFunction(()=>window.__WSS.mac,null,{timeout:30000});await vr.waitForTimeout(800);
 await vr.click('#ltbtn');await vr.waitForFunction(()=>__R.xr.isPresenting,null,{timeout:20000});
 await vr.addStyleTag({content:'body *{visibility:hidden!important} canvas{visibility:visible!important} body{background:#6b6258!important}'});
 for(let i=0;i<60&&!(await vr.evaluate(()=>__MAC.ready));i++)await vr.waitForTimeout(500);
 await vr.evaluate(()=>{macSetMode('ultra');macConnect();});
 await vr.waitForFunction(()=>__WORK.layout==='ultra'&&__WORK.live&&!__MAC.wait&&__wsVideo.videoWidth>0,null,{timeout:30000});await vr.waitForTimeout(1500);
 const aim=async()=>vr.evaluate(()=>{const c=__cam.getWorldPosition(new THREE.Vector3()),t=__wsGroup.getWorldPosition(new THREE.Vector3());const m=new THREE.Matrix4().lookAt(c,t,new THREE.Vector3(0,1,0));const q=new THREE.Quaternion().setFromRotationMatrix(m);__dev.quaternion.set(q.x,q.y,q.z,q.w);});
 // point the right controller at an object and pull the trigger
 const pointAt=async(expr)=>vr.evaluate(async(expr)=>{const o=eval(expr);o.updateMatrixWorld(true);const t=o.getWorldPosition(new THREE.Vector3());const p=new THREE.Vector3(.18,1.35,-.15);
   const C=__dev.controllers.right;C.position.set(p.x,p.y,p.z);const m=new THREE.Matrix4().lookAt(p,t,new THREE.Vector3(0,1,0));const q=new THREE.Quaternion().setFromRotationMatrix(m);C.quaternion.set(q.x,q.y,q.z,q.w);
   await new Promise(r=>setTimeout(r,400));const hov=controllers.map(c=>c.userData.hover?(c.userData.hover.mesh===o?'TARGET':'other'):null);
   C.updateButtonValue('trigger',1);await new Promise(r=>setTimeout(r,250));C.updateButtonValue('trigger',0);await new Promise(r=>setTimeout(r,400));return hov;},expr);
 await aim();await vr.waitForTimeout(500);
 console.log('hover at pill',await pointAt('__scrPill.mesh'),'menu open:',await vr.evaluate(()=>__SM.open));
 await vr.waitForTimeout(400);await vr.screenshot({path:'emu_menu.png'});
 const target=await vr.evaluate(()=>{const g=__scene.children.find(o=>o.children&&o.children.some(c=>c.userData&&c.userData.btn&&c.visible)&&o.visible&&o!==__ltBar);return !!g;});
 // find the "中" button in the menu and press it
 const idx=await vr.evaluate(()=>{window.__find=l=>{let f=null;__scene.traverse(o=>{if(!f&&o.userData&&o.userData.btn&&o.visible&&o.userData.btn.__label===l)f=o;});return f;};return 1;});
 console.log('hover at 文字 大',await pointAt("__SMROWS[1].items[2].mesh"),'menu open after:',await vr.evaluate(()=>__SM.open));
 await vr.waitForTimeout(6000);
 console.log('mac got',await mac.evaluate(()=>JSON.stringify(window.__vdReq)),await mac.evaluate(()=>window.__log.slice(-1)[0]),'scale saved',await vr.evaluate(()=>__WSS.uScale));
 console.log('errors',errs.filter(e=>!/hand model|Failed to fetch|GPU stall|ERR_FAILED|no video/.test(e)).slice(0,10));
 await b.close();srv.close();process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
