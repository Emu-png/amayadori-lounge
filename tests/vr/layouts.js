const {setup}=require('./harness');
(async()=>{const {b,srv,mac,vr,errs}=await setup();
 await vr.evaluate(()=>macPair());await vr.waitForFunction(()=>window.__WSS.mac,null,{timeout:30000});await vr.waitForTimeout(1000);
 await vr.click('#ltbtn');await vr.waitForFunction(()=>__R.xr.isPresenting,null,{timeout:20000});
 await vr.addStyleTag({content:'body *{visibility:hidden!important} canvas{visibility:visible!important} body{background:#6b6258!important}'});
 for(let i=0;i<60&&!(await vr.evaluate(()=>__MAC.ready));i++)await vr.waitForTimeout(500);
 await vr.evaluate(()=>macConnect());await vr.waitForFunction(()=>__WORK.live&&__wsVideo.videoWidth>0,null,{timeout:30000});
 const st=()=>vr.evaluate(()=>({rsl:__R.xr.getSession().renderState.layers.map(l=>l.constructor.name),fail:__XL.fail,layout:__WORK.layout,xl:__XL.on,lay:__XL.lay.map(L=>L?(L.constructor.name+' '+(L.width||0).toFixed(2)+'x'+(L.height||0).toFixed(2)):null),hole:__SCR.map(S=>S.mat.userData.hole.value),scr:__SCR.map(S=>S.g.visible?S.scr.scale.x.toFixed(2)+'x'+S.scr.scale.y.toFixed(2):'-'),op:__SCR[0].mat.opacity}));
 for(const m of (process.argv[2]||'mirror,ultra,mirror,dual,triple').split(',')){
   if(m!=='mirror'||true){await vr.evaluate(m=>macSetMode(m),m);}
   await vr.waitForFunction(m=>__WORK.layout===m&&__WORK.live&&!__MAC.wait&&__wsVideo.videoWidth>0,m,{timeout:30000}).catch(()=>console.log('timeout',m));
   await vr.waitForTimeout(2500);await vr.evaluate(()=>{const c=__cam.getWorldPosition(new THREE.Vector3()),t=__wsGroup.getWorldPosition(new THREE.Vector3());const m=new THREE.Matrix4().lookAt(c,t.clone().add(new THREE.Vector3(0,.05,0)),new THREE.Vector3(0,1,0));const q=new THREE.Quaternion().setFromRotationMatrix(m);__dev.quaternion.set(q.x,q.y,q.z,q.w);});await vr.waitForTimeout(600);console.log(m,JSON.stringify(await st()));await vr.screenshot({path:'emu_'+m+'_'+Date.now()%100000+'.png'});}
 console.log('errors',errs.filter(e=>!/hand model|Failed to fetch|GPU stall|ERR_FAILED/.test(e)).slice(0,10));
 await b.close();srv.close();process.exit(0);})().catch(e=>{console.error(e);process.exit(1);});
