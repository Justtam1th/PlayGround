import * as THREE from 'three';

const $=s=>document.querySelector(s);
const canvas=$('#world');
let started=false;
const keys={};
const scene=new THREE.Scene();
scene.background=new THREE.Color(0x6f8796);
scene.fog=new THREE.FogExp2(0x6f8796,.0022);

const renderer=new THREE.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'});
renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));
renderer.setSize(innerWidth,innerHeight);
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=THREE.PCFSoftShadowMap;
renderer.toneMapping=THREE.ACESFilmericToneMapping;
renderer.toneMappingExposure=1.08;

const camera=new THREE.PerspectiveCamera(50,innerWidth/innerHeight,.1,1100);
const hemi=new THREE.HemisphereLight(0xbad8ef,0x27313a,1.55);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffc58a,3.2);sun.position.set(-90,140,-120);sun.castShadow=true;
sun.shadow.mapSize.set(2048,2048);sun.shadow.camera.left=-180;sun.shadow.camera.right=180;sun.shadow.camera.top=180;sun.shadow.camera.bottom=-180;sun.shadow.camera.near=1;sun.shadow.camera.far=420;scene.add(sun);

const groundMat=new THREE.MeshStandardMaterial({color:0x2c3839,roughness:.82,metalness:.04});
const ground=new THREE.Mesh(new THREE.PlaneGeometry(1000,1000),groundMat);ground.rotation.x=-Math.PI/2;ground.receiveShadow=true;scene.add(ground);

function makeTexture(kind='road'){
 const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
 x.fillStyle=kind==='road'?'#343b3d':'#5b6461';x.fillRect(0,0,128,128);
 for(let i=0;i<650;i++){const v=kind==='road'?45+Math.random()*25:80+Math.random()*50;x.fillStyle=`rgba(${v},${v+2},${v},.28)`;x.fillRect(Math.random()*128,Math.random()*128,1+Math.random()*2,1+Math.random()*2)}
 const t=new THREE.CanvasTexture(c);t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.set(kind==='road'?55:20,kind==='road'?55:20);t.colorSpace=THREE.SRGBColorSpace;return t;
}
ground.material.map=makeTexture();ground.material.needsUpdate=true;

const buildings=[];
const wallColors=[0x8c8172,0x667175,0x4b5558,0xaaa28f,0x6d7472];
for(let gx=-4;gx<=4;gx++)for(let gz=-6;gz<=5;gz++){
 if(Math.abs(gz+1)<1 && Math.abs(gx)<5)continue;
 const road=(Math.abs(gx%2)===1 && Math.abs(gz%2)===1);
 if(road)continue;
 const w=34+(Math.random()*8-4),d=32+(Math.random()*8-4);
 const x=gx*88+(Math.random()*8-4),z=gz*88+(Math.random()*8-4);
 if(Math.abs(x)<24&&Math.abs(z+62)<35)continue;
 const h=14+Math.random()*Math.min(55,38+Math.abs(gz)*4);
 const mat=new THREE.MeshStandardMaterial({color:wallColors[(gx+gz+20)%wallColors.length],roughness:.72,metalness:.04});
 const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),mat);mesh.position.set(x,h/2,z);mesh.castShadow=mesh.receiveShadow=true;scene.add(mesh);buildings.push({x,z,w,d,h});
 const roof=new THREE.Mesh(new THREE.BoxGeometry(w*.86,.35,d*.86),new THREE.MeshStandardMaterial({color:0x303737,roughness:.9}));roof.position.set(x,h+.18,z);roof.castShadow=true;scene.add(roof);
}

// Roads and avenue markings
const roadMat=new THREE.MeshStandardMaterial({color:0x303738,roughness:.7,map:makeTexture('road')});
for(let i=-5;i<=5;i++){
 const road=new THREE.Mesh(new THREE.PlaneGeometry(18,1000),roadMat);road.rotation.x=-Math.PI/2;road.position.set(i*88,.018,0);road.receiveShadow=true;scene.add(road);
}
for(let i=-6;i<=5;i++){
 const road=new THREE.Mesh(new THREE.PlaneGeometry(1000,18),roadMat);road.rotation.x=-Math.PI/2;road.position.set(0,.02,i*88);road.receiveShadow=true;scene.add(road);
}
const lineMat=new THREE.MeshBasicMaterial({color:0xb9a979});
for(let i=-5;i<=5;i++)for(let z=-480;z<480;z+=18){const line=new THREE.Mesh(new THREE.PlaneGeometry(.18,7),lineMat);line.rotation.x=-Math.PI/2;line.position.set(i*88,.026,z);scene.add(line)}

// Canal, quay and reflections
const canal=new THREE.Mesh(new THREE.PlaneGeometry(1000,28,new THREE.PlaneGeometry),new THREE.MeshPhysicalMaterial({color:0x1d5662,roughness:.16,metalness:.25,transparent:true,opacity:.82}));
canal.rotation.x=-Math.PI/2;canal.position.set(0,.08,-62);scene.add(canal);
for(const x of [-58,58]){const quay=new THREE.Mesh(new THREE.BoxGeometry(5,.55,1000),new THREE.MeshStandardMaterial({color:0x718078,roughness:.85}));quay.position.set(x,.28,-62);quay.castShadow=true;quay.receiveShadow=true;scene.add(quay)}

function makePerson(color=0x3e5965){
 const root=new THREE.Group();const mat=new THREE.MeshStandardMaterial({color,roughness:.65});
 const torso=new THREE.Mesh(new THREE.CapsuleGeometry(.42,.75,4,8),mat);torso.position.y=1.35;torso.castShadow=true;root.add(torso);
 const head=new THREE.Mesh(new THREE.SphereGeometry(.28,12,8),new THREE.MeshStandardMaterial({color:0x9b745d,roughness:.6}));head.position.y=2.15;head.castShadow=true;root.add(head);
 const legs=[],arms=[];
 for(const side of [-1,1]){const leg=new THREE.Group();leg.position.set(side*.22,.85,0);const mesh=new THREE.Mesh(new THREE.CapsuleGeometry(.13,.62,3,6),new THREE.MeshStandardMaterial({color:0x252d31,roughness:.75}));mesh.position.y=-.38;leg.add(mesh);root.add(leg);legs.push(leg);const arm=new THREE.Group();arm.position.set(side*.55,1.58,0);const am=new THREE.Mesh(new THREE.CapsuleGeometry(.11,.62,3,6),mat);am.position.y=-.32;arm.add(am);root.add(arm);arms.push(arm)}
 scene.add(root);return {root,legs,arms};
}
const playerState={yaw:0,speed:0,stamina:100,health:100,ammo:12,reserve:60,heat:0,mission:0,damageTimer:0,walkPhase:0,inCar:false,lastShot:-1000,shots:0,fireHeld:false};
const player=makePerson(0x263e48);player.root.position.set(0,0,10);

// Minimal cloth surface attached to the torso
const clothGeo=new THREE.PlaneGeometry(.9,.95,8,10);const clothPos=clothGeo.attributes.position;
for(let i=0;i<clothPos.count;i++)clothPos.setZ(i,clothPos.getZ(i));
clothGeo.translate(0,-.55,.38);const clothState=[];
for(let i=0;i<clothPos.count;i++)clothState.push({x:clothPos.getX(i),y:clothPos.getY(i),z:clothPos.getZ(i),px:clothPos.getX(i),py:clothPos.getY(i),pz:clothPos.getZ(i)});
player.clothGeo=clothGeo;player.clothState=clothState;
const cloth=new THREE.Mesh(clothGeo,new THREE.MeshStandardMaterial({color:0x3e5965,side:THREE.DoubleSide,roughness:.8}));cloth.position.y=1.35;player.root.add(cloth);

function makeCar(){const root=new THREE.Group();const body=new THREE.Mesh(new THREE.BoxGeometry(2.2,.7,4.6),new THREE.MeshPhysicalMaterial({color:0x9e302c,metalness:.62,roughness:.25,clearcoat:1}));body.position.y=.65;body.castShadow=true;root.add(body);const cabin=new THREE.Mesh(new THREE.BoxGeometry(1.82,.65,2.1),new THREE.MeshStandardMaterial({color:0x17252b,metalness:.3,roughness:.18}));cabin.position.set(0,1.22,-.25);cabin.castShadow=true;root.add(cabin);for(const x of [-1.15,1.15])for(const z of [-1.45,1.45]){const wheel=new THREE.Mesh(new THREE.CylinderGeometry(.48,.48,.28,12),new THREE.MeshStandardMaterial({color:0x111313,roughness:.75}));wheel.rotation.z=Math.PI/2;wheel.position.set(x,.48,z);wheel.castShadow=true;root.add(wheel)}scene.add(root);return root}
const car=makeCar();car.position.set(18,.02,-18);car.rotation.y=.35;

const enemyPositions=[[25,8],[42,-38],[68,-78],[-32,-84],[-68,-26],[85,28],[112,-118]];
const enemies=enemyPositions.map((p,i)=>{const person=makePerson(i%2?0x6b4a32:0x4c3735);person.root.position.set(p[0],0,p[1]);return {person,hp:100,alive:true,alert:false,phase:i*.8}});

// Instanced street lights
const poles=new THREE.InstancedMesh(new THREE.CylinderGeometry(.07,.09,6,8),new THREE.MeshStandardMaterial({color:0x3a4646,metalness:.7,roughness:.35}),24);
const dummy=new THREE.Object3D();let pi=0;for(let i=-3;i<=3;i++){for(const z of [-52,52]){dummy.position.set(i*88,3,z);dummy.updateMatrix();poles.setMatrixAt(pi++,dummy.matrix)}}scene.add(poles);

// Leaf particles
const leafData=Array.from({length:170},()=>({x:(Math.random()-.5)*150,y:Math.random()*20,z:(Math.random()-.5)*150,phase:Math.random()*6,speed:.25+Math.random()*0.5,size:.035+Math.random()*.035}));
const leafParticles=new THREE.InstancedMesh(new THREE.SphereGeometry(.08,5,4),new THREE.MeshStandardMaterial({color:0x78945c,roughness:.7}),leafData.length);scene.add(leafParticles);
const temp=new THREE.Object3D();

let toastTimer=0;
function toast(text){$('#toast').textContent=text;$('#toast').classList.add('show');toastTimer=3}
function updateMission(){if(playerState.mission===1){$('#mission-title').textContent='CLEAN THE BLOCK';$('#mission-copy').textContent='The crew is closing in. Neutralize the threats.';$('#mission-step').innerHTML='02 <i>/</i> 03';$('#objective-hint').innerHTML='ELIMINATE HOSTILES <b>→</b>';}if(playerState.mission===2){$('#mission-title').textContent='THE SAFEHOUSE';$('#mission-copy').textContent='Take the car north. Reach the marked safehouse.';$('#mission-step').innerHTML='03 <i>/</i> 03';$('#objective-hint').innerHTML='DRIVE TO THE HILLS <b>→</b>';}}

// Input and controls
canvas.addEventListener('click',()=>{if(!started)return;if(canvas.requestPointerLock&&document.pointerLockElement!==canvas)canvas.requestPointerLock();shoot();});
document.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas)playerState.yaw-=e.movementX*.0021});
document.addEventListener('pointerlockchange',()=>$('#crosshair').classList.toggle('active',document.pointerLockElement===canvas));
window.addEventListener('keydown',e=>{const k=e.key.toLowerCase();keys[k]=true;if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();if(k==='e')interact();if(k==='r')reload();});
window.addEventListener('keyup',e=>keys[e.key.toLowerCase()]=false);
$('#start-button').addEventListener('click',()=>{started=true;$('#start-screen').classList.add('hidden');$('#loading').classList.add('done');toast('WELCOME TO THE CITY, V.');if(canvas.requestPointerLock)canvas.requestPointerLock();});
document.querySelectorAll('.mobile-controls [data-key]').forEach(btn=>{const k=btn.dataset.key;const down=e=>{e.preventPrevent?e.preventPrevent():e.preventDefault();keys[k]=true};const up=()=>keys[k]=false;btn.addEventListener('pointerdown',down);btn.addEventListener('pointerup',up);btn.addEventListener('pointerleave',up)});
document.querySelectorAll('[data-action]').forEach(btn=>{const action=btn.dataset.action;btn.addEventListener('pointerdown',e=>{e.preventDefault();if(action==='fire'){playerState.fireHeld=true;shoot()}if(action==='enter')interact();if(action==='sprint')keys.shift=true});const up=()=>{if(action==='fire')playerState.fireHeld=false;if(action==='sprint')keys.shift=false};btn.addEventListener('pointerup',up);btn.addEventListener('pointerleave',up)});

const tracers=[];
function interact(){if(!started)return;if(playerState.inCar){playerState.inCar=false;player.root.visible=true;player.root.position.copy(car.position);player.root.position.x+=2.2;playerState.speed=0;toast('ON FOOT · KEEP MOVING');return}if(player.root.position.distanceTo(car.position)<5.2){playerState.inCar=true;player.root.visible=false;playerState.yaw=car.rotation.y;toast('VEHICLE ACQUIRED · LOSE THE HEAT');if(playerState.mission===0){playerState.mission=1;updateMission();enemies.forEach(e=>e.alert=true)}}else toast('NO VEHICLE IN REACH')}
function reload(){if(playerState.ammo===12||playerState.reserve<=0)return;const n=Math.min(12-playerState.ammo,playerState.reserve);playerState.ammo+=n;playerState.reserve-=n;$('#ammo-count').textContent=playerState.ammo;$('#reserve-count').textContent=playerState.reserve;toast('RELOADED · 9MM')}
function shoot(){if(!started||playerState.inCar||performance.now()-playerState.lastShot<235)return;playerState.lastShot=performance.now();if(playerState.ammo<=0){toast('EMPTY · PRESS R TO RELOAD');return}playerState.ammo--;$('#ammo-count').textContent=playerState.ammo;playerState.heat=Math.min(5,playerState.heat+.24);const origin=player.root.position.clone().add(new THREE.Vector3(0,1.55,0));const forward=new THREE.Vector3(Math.sin(playerState.yaw),0,-Math.cos(playerState.yaw));let chosen=null,best=Infinity;
 for(const e of enemies){if(!e.alive)continue;e.alert=true;const target=e.person.root.position.clone().add(new THREE.Vector3(0,1.25,0));const delta=target.clone().sub(origin),dist=delta.length(),align=delta.normalize().dot(forward);if(align>.965&&dist<best&&dist<70){best=dist;chosen=e}}
 if(chosen){chosen.hp-=34;if(chosen.hp<=0){chosen.alive=false;chosen.person.root.rotation.x=-.75;chosen.person.root.position.y=-.38;playerState.heat=Math.min(5,playerState.heat+.65);toast('THREAT NEUTRALIZED');if(playerState.mission===1&&enemies.filter(e=>!e.alive).length>=4){playerState.mission=2;updateMission();toast('BLOCK CLEARED · GET TO THE SAFEHOUSE')}}}
 const end=chosen?chosen.person.root.position.clone().add(new THREE.Vector3(0,1.2,0)):origin.clone().addScaledVector(forward,38);const line=new THREE.Line(new THREE.BufferGeometry().setFromPoints([origin,end]),new THREE.LineBasicMaterial({color:0xffd09a,transparent:true,opacity:.9}));scene.add(line);tracers.push({line,life:.065});}

function blockCollision(x,z){for(const b of buildings)if(Math.abs(x-b.x)<b.w/2+1.1&&Math.abs(z-b.z)<b.d/2+1.1)return true;return false}
function updateMovement(dt,t){const up=keys.w||keys.arrowup,down=keys.s||keys.arrowdown,left=keys.a||keys.arrowleft,right=keys.d||keys.arrowright;
 if(playerState.inCar){const throttle=(up?1:0)-(down?1:0);playerState.speed=THREE.MathUtils.damp(playerState.speed,throttle*(keys.shift?28:19),1.8,dt);if(Math.abs(playerState.speed)>.5)car.rotation.y+=(right?1:0)*dt*1.15-(left?1:0)*dt*1.15;const dir=new THREE.Vector3(Math.sin(car.rotation.y),0,-Math.cos(car.rotation.y));const next=car.position.clone().addScaledVector(dir,playerState.speed*dt);if(!blockCollision(next.x,next.z))car.position.copy(next);else playerState.speed*=-.22;player.root.position.copy(car.position);playerState.yaw=car.rotation.y}
 else{let ix=(right?1:0)-(left?1:0),iz=(down?1:0)-(up?1:0);const mag=Math.hypot(ix,iz);if(mag){ix/=mag;iz/=mag}const speed=keys.shift&&playerState.stamina>2?8.3:5.2;if(keys.shift&&mag)playerState.stamina=Math.max(0,playerState.stamina-27*dt);else playerState.stamina=Math.min(100,playerState.stamina+17*dt);const sy=Math.sin(playerState.yaw),cy=Math.cos(playerState.yaw);const vx=(ix*cy+iz*sy)*speed,vz=(-ix*sy+iz*cy)*speed;playerState.speed=THREE.MathUtils.damp(playerState.speed,mag*speed,7,dt);const nx=player.root.position.x+vx*dt,nz=player.root.position.z+vz*dt;if(!blockCollision(nx,player.root.position.z))player.root.position.x=nx;if(!blockCollision(player.root.position.x,nz))player.root.position.z=nz;if(mag)player.root.rotation.y=THREE.MathUtils.damp(player.root.rotation.y,Math.atan2(vx,-vz),9,dt);playerState.walkPhase+=dt*(keys.shift?12:8)}
 const phase=playerState.walkPhase,moving=Math.abs(playerState.speed)>.5;player.legs.forEach((leg,i)=>leg.rotation.x=moving?Math.sin(phase+i*Math.PI)*.55:THREE.MathUtils.damp(leg.rotation.x,0,8,dt));player.arms.forEach((arm,i)=>arm.rotation.x=moving?Math.sin(phase+i*Math.PI)*.43:0);
}
function updateEnemies(dt,t){for(const e of enemies){if(!e.alive)continue;const p=e.person,delta=player.root.position.clone().sub(p.root.position),dist=delta.length();if(e.alert&&dist>5&&dist<38){const dir=delta.normalize();p.root.position.addScaledVector(dir,dt*1.25);p.root.rotation.y=Math.atan2(dir.x,dir.z);p.legs.forEach((l,i)=>l.rotation.x=Math.sin(t*6+i*Math.PI)*.35);if(dist<18&&t-e.phase>2.6){e.phase=t;playerState.health=Math.max(0,playerState.health-7);playerState.damageTimer=.18;playerState.heat=Math.min(5,playerState.heat+.13)}}else if(!e.alert){p.root.position.x+=Math.sin(t*.45+e.phase)*dt*.18;p.root.position.z+=Math.cos(t*.39+e.phase)*dt*.15}}}
function updateLeaves(t){for(let i=0;i<leafData.length;i++){const p=leafData[i],x=player.root.position.x+p.x+Math.sin(t*.4+p.phase)*2,y=1.4+((p.y+Math.sin(t*p.speed+p.phase)*2+t*p.speed*1.4)%23+23)%23,z=player.root.position.z+p.z+Math.cos(t*.3+p.phase)*2;temp.position.set(x,y,z);temp.rotation.set(Math.sin(t+p.phase),t*.7+p.phase,Math.cos(t*.5+p.phase));temp.scale.set(p.size,p.size*1.8,1);temp.updateMatrix();leafParticles.setMatrixAt(i,temp.matrix)}leafParticles.instanceMatrix.needsUpdate=true}
function drawMinimap(){const c=$('#minimap'),ctx=c.getContext('2d'),w=c.width,h=c.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#1d2b30';ctx.fillRect(0,0,w,h);const px=player.root.position.x,pz=player.root.position.z,scale=.66;ctx.save();ctx.translate(w/2,h/2);ctx.rotate(-playerState.yaw);ctx.scale(scale,scale);ctx.translate(-px,-pz);ctx.fillStyle='#394344';for(let i=-5;i<=5;i++){ctx.fillRect(i*88-8,-520,16,1040);ctx.fillRect(-520,i*88-8,1040,16)}ctx.fillStyle='#778078';for(const b of buildings)ctx.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d);ctx.fillStyle='#24505a';ctx.fillRect(-500,-76,1000,28);for(const e of enemies)if(e.alive){ctx.fillStyle=e.alert?'#ff745f':'#d29a59';ctx.beginPath();ctx.arc(e.person.root.position.x,e.person.root.position.z,1.5,0,Math.PI*2);ctx.fill()}ctx.fillStyle='#e09d63';ctx.beginPath();ctx.arc(car.position.x,car.position.z,3,0,Math.PI*2);ctx.fill();ctx.restore();ctx.beginPath();ctx.moveTo(w/2,h/2-7);ctx.lineTo(w/2-5,h/2+5);ctx.lineTo(w/2+5,h/2+5);ctx.closePath();ctx.fillStyle='#74eee0';ctx.fill();ctx.strokeStyle='#071316';ctx.lineWidth=1;ctx.stroke()}
function updateHUD(dt){$('#hp-text').textContent=Math.ceil(playerState.health);$('#hp-bar').style.width=`${playerState.health}%`;$('#stamina-bar').style.width=`${playerState.stamina}%`;const stars=Math.ceil(playerState.heat);$('#stars').innerHTML=Array.from({length:5},(_,i)=>`<span class="${i<stars?'lit':''}">${i<stars?'★':'◇'}</span>`).join(' ');const near=!playerState.inCar&&player.root.position.distanceTo(car.position)<5.2;$('#interact-prompt').classList.toggle('visible',near);$('#interact-prompt span').textContent=playerState.inCar?'EXIT VEHICLE':'GET IN';const safe=new THREE.Vector3(0,0,-190);const meter=playerState.mission===0?(near?35:Math.min(30,player.root.position.distanceTo(car.position)<12?20:4)):playerState.mission===1?Math.round(enemies.filter(e=>!e.alive).length/7*100):Math.min(100,Math.round(Math.max(0,1-player.root.position.distanceTo(safe)/190)*100));$('#mission-progress').style.width=`${meter}%`;if(playerState.mission===2&&player.root.position.distanceTo(safe)<22){playerState.mission=3;$('#mission-title').textContent='YOU MADE IT OUT';$('#mission-copy').textContent='The city keeps its secrets. Tonight, you keep yours.';$('#mission-step').innerHTML='03 <i>/</i> 03';$('#objective-hint').innerHTML='MISSION COMPLETE <b>✓</b>';$('#mission-progress').style.width='100%';toast('MISSION COMPLETE · FREE ROAM UNLOCKED')}if(playerState.damageTimer>0){playerState.damageTimer-=dt;$('#damage-flash').classList.add('hit')}else $('#damage-flash').classList.remove('hit');if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('#toast').classList.remove('show')}$('#district-label').textContent=Math.abs(player.root.position.z+62)<35?'VESPUCCI CANALS':player.root.position.z<-130?'VINEWOOD HILLS':Math.abs(player.root.position.x)<80?'LA PUERTA':'DOWNTOWN';$('#location-name').textContent=player.root.position.z<-130?'VINEWOOD HILLS':Math.abs(player.root.position.z+62)<35?'VESPUCCI CANALS':'LA PUERTA'}

const clock=new THREE.Clock();let lastMap=0;
function animate(){requestAnimationFrame(animate);const dt=Math.min(clock.getDelta(),.05),t=clock.elapsedTime;updateMovement(dt,t);updateEnemies(dt,t);updateLeaves(t);for(let i=tracers.length-1;i>=0;i--){tracers[i].life-=dt;if(tracers[i].life<=0){scene.remove(tracers[i].line);tracers.splice(i,1)}}if(playerState.fireHeld&&performance.now()%235<20)shoot();updateHUD(dt);if(t-lastMap>.12){drawMinimap();lastMap=t}const target=playerState.inCar?car.position:player.root.position;const dist=playerState.inCar?10:8.5;const desired=new THREE.Vector3(target.x-Math.sin(playerState.yaw)*dist,target.y+4.2,target.z+Math.cos(playerState.yaw)*dist);camera.position.lerp(desired,1-Math.pow(.001,dt));camera.lookAt(target.x,target.y+1.35,target.z);canal.material.opacity=.78+.04*Math.sin(t*1.2);renderer.render(scene,camera)}animate();
window.addEventListener('resize',()=>{camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix();renderer.setPixelRatio(Math.min(devicePixelRatio,1.75));renderer.setSize(innerWidth,innerHeight)});
