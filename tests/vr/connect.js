// Connect ボタン（Vision Pro 風）: Mac の画面の上に小さく出る／× で閉じる／目をそらして戻すと再表示／Connect で接続
const {setup}=require('./harness');
(async()=>{const {b,srv,mac,vr,errs}=await setup();
 await vr.evaluate(()=>macPair());await vr.waitForFunction(()=>window.__WSS.mac,null,{timeout:30000});
 await vr.click('#ltbtn');await vr.waitForFunction(()=>__R.xr.isPresenting,null,{timeout:20000});
 await vr.addStyleTag({content:'body *{visibility:hidden!important} canvas{visibility:visible!important} body{background:#6b6258!important}'});
 for(let i=0;i<60&&!(await vr.evaluate(()=>__MAC.ready));i++)await vr.waitForTimeout(500);
 // a stand-in MacBook (14"): keyboard deck at the calibrated spot, screen 0.31 x 0.20 hinged at the back, tilted back 15°
 await vr.evaluate(()=>{const kb=macKeyboard(new THREE.Vector3()),c=__cam.getWorldPosition(new THREE.Vector3());const g=new THREE.Group();g.position.copy(kb);g.lookAt(c.x,kb.y,c.z);
   const deck=new THREE.Mesh(new THREE.BoxGeometry(.31,.012,.22),new THREE.MeshBasicMaterial({color:0x8a8d93}));g.add(deck);
   const hinge=new THREE.Group();hinge.position.set(0,.006,-.11);hinge.rotation.x=-.26;g.add(hinge);
   const scr=new THREE.Mesh(new THREE.BoxGeometry(.31,.2,.006),new THREE.MeshBasicMaterial({color:0x1d2433}));scr.position.y=.1;hinge.add(scr);
   const disp=new THREE.Mesh(new THREE.PlaneGeometry(.29,.18),new THREE.MeshBasicMaterial({color:0x3a6ea8}));disp.position.set(0,.1,-.003);disp.rotation.y=Math.PI;hinge.add(disp);
   __scene.add(g);__rig.attach(g);window.__lap=g;});
 const look=async(dx)=>vr.evaluate(dx=>{const c=__cam.getWorldPosition(new THREE.Vector3()),t=macKeyboard(new THREE.Vector3());t.y+=.12;t.x+=dx;const P=__cam.parent;P.worldToLocal(c);P.worldToLocal(t);const m=new THREE.Matrix4().lookAt(c,t,new THREE.Vector3(0,1,0));const q=new THREE.Quaternion().setFromRotationMatrix(m);__dev.quaternion.set(q.x,q.y,q.z,q.w);},dx);
 const pointAt=async(expr)=>vr.evaluate(async(expr)=>{const o=eval(expr);o.updateMatrixWorld(true);const t=__cam.parent.worldToLocal(o.getWorldPosition(new THREE.Vector3()));const p=new THREE.Vector3(.18,1.35,-.15);
   const C=__dev.controllers.right;C.position.set(p.x,p.y,p.z);const m=new THREE.Matrix4().lookAt(p,t,new THREE.Vector3(0,1,0));const q=new THREE.Quaternion().setFromRotationMatrix(m);C.quaternion.set(q.x,q.y,q.z,q.w);
   await new Promise(r=>setTimeout(r,400));const hov=controllers.map(c=>c.userData.hover?(c.userData.hover.mesh===o?'TARGET':'other'):null);
   C.updateButtonValue('trigger',1);await new Promise(r=>setTimeout(r,250));C.updateButtonValue('trigger',0);await new Promise(r=>setTimeout(r,400));return hov;},expr);
 const vis=()=>vr.evaluate(()=>__macBtn.mesh.visible);
 await look(0);await vr.waitForTimeout(1500);console.log('looking at the Mac: shown',await vis());
 await vr.evaluate(()=>{__dev.controllers.right.position.set(.3,.8,0);});await vr.waitForTimeout(300);await vr.screenshot({path:'emu_connect.png'});const P0=await vr.evaluate(()=>[__dev.position.x,__dev.position.y,__dev.position.z]);await vr.evaluate(()=>{const t=__macBtn.mesh.getWorldPosition(new THREE.Vector3());const P=__cam.parent;P.worldToLocal(t);__dev.position.set(t.x,t.y-.02,t.z+.25);const m=new THREE.Matrix4().lookAt(new THREE.Vector3(t.x,t.y-.02,t.z+.25),new THREE.Vector3(t.x,t.y-.05,t.z),new THREE.Vector3(0,1,0));const q=new THREE.Quaternion().setFromRotationMatrix(m);__dev.quaternion.set(q.x,q.y,q.z,q.w);});await vr.waitForTimeout(800);await vr.screenshot({path:'emu_connect_near.png'});const H0=await vr.evaluate(()=>1);await vr.evaluate(p=>__dev.position.set(...p),P0);await look(0);await vr.waitForTimeout(800);
 console.log('press ×',await pointAt('__macBtn.mesh.children[0]'));await vr.waitForTimeout(1200);console.log(' shown after ×',await vis());
 await look(1.6);await vr.waitForTimeout(2500);await look(0);await vr.waitForTimeout(1500);console.log(' shown after looking away and back',await vis());
 console.log('press Connect',await pointAt('__macBtn.mesh'));
 await vr.waitForFunction(()=>__WORK.live,null,{timeout:30000}).then(()=>console.log(' connected: live')).catch(()=>console.log(' NOT connected'));
 console.log('errors',errs.filter(e=>!/hand model|Failed to fetch|GPU stall|ERR_FAILED|no video/.test(e)).slice(0,10));
 await b.close();srv.close();process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
