
// Camera-relative third-person movement, compact vehicle handling and hit-scan combat.
function lockMouse(){if(started&&canvas.requestPointerLock)canvas.requestPointerLock();}
canvas.addEventListener('click',()=>{if(!started)return;lockMouse();shoot();});
document.addEventListener('mousemove',e=>{if(document.pointerLockElement===canvas){playerState.yaw-=e.movementX*.0021;}});
document.addEventListener('pointerlockchange',()=>$('#crosshair').classList.toggle('active',document.pointerLockElement===canvas));
window.addEventListener('keydown',e=>{const k=e.key.toLowerCase();keys[k]=true;if([' ','arrowup','arrowdown','arrowleft','arrowright'].includes(k))e.preventDefault();if(k==='e')interact();if(k==='r')reload();});
window.addEventListener('keyup',e=>keys[e.key.toLowerCase()]=false);
$('#start-button').addEventListener('click',()=>{started=true;$('#start-screen').classList.add('hidden');$('#loading').classList.add('done');toast('WELCOME TO THE CITY, V.');lockMouse();});
const touchBtns=document.querySelectorAll('.mobile-controls [data-key]');
touchBtns.forEach(btn=>{const key=btn.dataset.key;const down=e=>{e.preventDefault();keys[key]=true;btn.classList.add('pressed');};const up=e=>{e.preventDefault();keys[key]=false;btn.classList.remove('pressed');};btn.addEventListener('pointerdown',down);btn.addEventListener('pointerup',up);btn.addEventListener('pointerleave',up);});
document.querySelectorAll('[data-action]').forEach(btn=>{const action=btn.dataset.action;btn.addEventListener('pointerdown',e=>{e.preventDefault();btn.classList.add('pressed');if(action==='fire'){playerState.fireHeld=true;shoot();}if(action==='enter')interact();if(action==='sprint')keys.shift=true;});const up=()=>{btn.classList.remove('pressed');if(action==='fire')playerState.fireHeld=false;if(action==='sprint')keys.shift=false;};btn.addEventListener('pointerup',up);btn.addEventListener('pointerleave',up);});
function interact(){if(!started)return;if(playerState.inCar){playerState.inCar=false;player.root.visible=true;player.root.position.copy(car.position);player.root.position.x+=Math.sin(playerState.yaw+Math.PI/2)*2.2;player.root.position.z+=Math.cos(playerState.yaw+Math.PI/2)*2.2;playerState.yaw=car.rotation.y;playerState.speed=0;toast('ON FOOT · KEEP MOVING');return;}
 const d=player.root.position.distanceTo(car.position);if(d<5.2){playerState.inCar=true;player.root.visible=false;playerState.yaw=car.rotation.y;toast('VEHICLE ACQUIRED · LOSE THE HEAT');if(playerState.mission===0){playerState.mission=1;updateMission();enemies.forEach(e=>e.alert=true);}}else toast('NO VEHICLE IN REACH');}
function reload(){if(playerState.ammo===12||playerState.reserve<=0)return;const n=Math.min(12-playerState.ammo,playerState.reserve);playerState.ammo+=n;playerState.reserve-=n;$('#ammo-count').textContent=playerState.ammo;$('#reserve-count').textContent=playerState.reserve;toast('RELOADED · 9MM');}
const tracers=[];
function shoot(){if(!started||playerState.inCar||performance.now()-playerState.lastShot<235)return;playerState.lastShot=performance.now();if(playerState.ammo<=0){toast('EMPTY · PRESS R TO RELOAD');return;}playerState.ammo--;playerState.shots++;$('#ammo-count').textContent=playerState.ammo;playerState.heat=Math.min(5,playerState.heat+.24);enemies.forEach(e=>{if(e.alive)e.alert=true;});
 const origin=player.root.position.clone().add(new THREE.Vector3(0,1.55,0));const forward=new THREE.Vector3(Math.sin(playerState.yaw),0,-Math.cos(playerState.yaw));
 let chosen=null,best=Infinity;
 for(const e of enemies){if(!e.alive)continue;const target=e.person.root.position.clone().add(new THREE.Vector3(0,1.25,0));const delta=target.clone().sub(origin);const distance=delta.length();const alignment=delta.normalize().dot(forward);if(alignment>.965&&distance<best&&distance<70){best=distance;chosen=e;}}
 if(chosen){chosen.hp-=34;chosen.alert=true;if(chosen.hp<=0){chosen.alive=false;chosen.person.root.rotation.x=-.75;chosen.person.root.position.y=-.38;playerState.heat=Math.min(5,playerState.heat+.65);toast('THREAT NEUTRALIZED');const dead=enemies.filter(e=>!e.alive).length;if(playerState.mission===1&&dead>=4){playerState.mission=2;updateMission();toast('BLOCK CLEARED · GET TO THE SAFEHOUSE');}}}
 // A short emissive tracer flashes from the muzzle toward the aim line.
 const end=chosen?chosen.person.root.position.clone().add(new THREE.Vector3(0,1.2,0)):origin.clone().addScaledVector(forward,38);const geom=new THREE.BufferGeometry().setFromPoints([origin,end]);const line=new THREE.Line(geom,new THREE.LineBasicMaterial({color:0xffd09a,transparent:true,opacity:.9}));scene.add(line);tracers.push({line,life:.065});
}

function updateCloth(person,dt,t){
 const {clothGeo,clothState}=person;const attr=clothGeo.attributes.position;const wind=Math.sin(t*.7+person.root.position.x*.05)*.14+(playerState.inCar?playerState.speed*.035:playerState.speed*.018);
 for(let i=0;i<clothState.length;i++){
  const p=clothState[i],y=attr.getY(i);if(y>.22){p.x=attr.getX(i);p.y=y;p.z=attr.getZ(i);p.px=p.x;p.py=p.y;p.pz=p.z;continue;}
  const vx=(p.x-p.px)*.985,vy=(p.y-p.py)*.985,vz=(p.z-p.pz)*.985;p.px=p.x;p.py=p.y;p.pz=p.z;p.x+=vx+wind*dt;p.y+=vy-.9*dt*dt;p.z+=vz+Math.sin(t*2.1+i*.7)*.002;
 }
 // Preserve horizontal and vertical weave lengths; pinned shoulder row follows the rig.
 const idx=(x,y)=>y*9+x;
 for(let pass=0;pass<2;pass++)for(let y=0;y<10;y++)for(let x=0;x<9;x++){
  const i=idx(x,y),p=clothState[i];for(const [nx,ny,rest] of [[x+1,y,.055],[x,y+1,.056]]){if(nx>=9||ny>=11)continue;const q=clothState[idx(nx,ny)],dx=q.x-p.x,dy=q.y-p.y,dz=q.z-p.z,d=Math.hypot(dx,dy,dz)||1,k=(d-rest)/d*.35;if(y===0){q.x-=dx*k;q.y-=dy*k;q.z-=dz*k;}else{p.x+=dx*k*.5;p.y+=dy*k*.5;p.z+=dz*k*.5;q.x-=dx*k*.5;q.y-=dy*k*.5;q.z-=dz*k*.5;}}
 }
 for(let i=0;i<clothState.length;i++){const p=clothState[i];attr.setXYZ(i,p.x,p.y,p.z);}attr.needsUpdate=true;clothGeo.computeVertexNormals();
}
function blockCollision(x,z){for(const b of buildings){if(Math.abs(x-b.x)<b.w/2+1.1&&Math.abs(z-b.z)<b.d/2+1.1&&Math.abs(z+62)>16)return true;}return false;}
function updateMovement(dt,t){
 const up=keys.w||keys.arrowup,down=keys.s||keys.arrowdown,left=keys.a||keys.arrowleft,right=keys.d||keys.arrowright;
 if(playerState.inCar){const throttle=(up?1:0)-(down?1:0);playerState.speed=THREE.MathUtils.damp(playerState.speed,throttle*(keys.shift?28:19),1.8,dt);if(Math.abs(playerState.speed)>.5)car.rotation.y+=(right?1:0)*(dt*1.15)*(playerState.speed>0?1:-1)-(left?1:0)*(dt*1.15)*(playerState.speed>0?1:-1);const dir=new THREE.Vector3(Math.sin(car.rotation.y),0,-Math.cos(car.rotation.y));const next=car.position.clone().addScaledVector(dir,playerState.speed*dt);if(!blockCollision(next.x,next.z)){car.position.copy(next);}else{playerState.speed*=-.22;playerState.health=Math.max(0,playerState.health-2);}
  player.root.position.copy(car.position);playerState.yaw=car.rotation.y;car.position.y=Math.sin(t*12)*Math.min(.035,Math.abs(playerState.speed)*.0015);
 }else{
  let ix=(right?1:0)-(left?1:0),iz=(down?1:0)-(up?1:0);const mag=Math.hypot(ix,iz);if(mag){ix/=mag;iz/=mag;}
  const speed=keys.shift&&playerState.stamina>2?8.3:5.2;if(keys.shift&&mag)playerState.stamina=Math.max(0,playerState.stamina-27*dt);else playerState.stamina=Math.min(100,playerState.stamina+17*dt);
  const sy=Math.sin(playerState.yaw),cy=Math.cos(playerState.yaw);const vx=(ix*cy+iz*sy)*speed,vz=(-ix*sy+iz*cy)*speed;playerState.speed=THREE.MathUtils.damp(playerState.speed,mag*speed,7,dt);
  const nx=player.root.position.x+vx*dt,nz=player.root.position.z+vz*dt;if(!blockCollision(nx,player.root.position.z))player.root.position.x=nx;if(!blockCollision(player.root.position.x,nz))player.root.position.z=nz;
  if(mag){player.root.rotation.y=THREE.MathUtils.damp(player.root.rotation.y,Math.atan2(vx,-vz),9,dt);playerState.walkPhase+=dt*(keys.shift?12:8);}
 }
 const phase=playerState.walkPhase;const moving=Math.abs(playerState.speed)>.5;
 player.legs.forEach((leg,i)=>{leg.rotation.x=moving?Math.sin(phase+i*Math.PI)*.55:THREE.MathUtils.damp(leg.rotation.x,0,8,dt);});
 player.arms.forEach((arm,i)=>{arm.rotation.x=moving?Math.sin(phase+i*Math.PI)*.43:(playerState.inCar?0:0);});
 updateCloth(player,dt,t);
}

function updateEnemies(dt,t){for(const e of enemies){if(!e.alive)continue;const p=e.person;const delta=player.root.position.clone().sub(p.root.position);const dist=delta.length();if(e.alert&&dist>5&&dist<38){const dir=delta.normalize();p.root.position.addScaledVector(dir,dt*1.25);p.root.rotation.y=Math.atan2(-dir.x,dir.z);p.legs.forEach((l,i)=>l.rotation.x=Math.sin(t*6+i*Math.PI)*.35);if(dist<18&&t-e.phase>2.6){e.phase=t;playerState.health=Math.max(0,playerState.health-7);playerState.damageTimer=.18;playerState.heat=Math.min(5,playerState.heat+.13);const shot=new THREE.Line(new THREE.BufferGeometry().setFromPoints([p.root.position.clone().add(new THREE.Vector3(0,1.4,0)),player.root.position.clone().add(new THREE.Vector3(0,1.2,0))]),new THREE.LineBasicMaterial({color:0xf67d58,transparent:true,opacity:.65}));scene.add(shot);tracers.push({line:shot,life:.11});}}else if(!e.alert){p.root.position.x+=Math.sin(t*.45+e.phase)*dt*.18;p.root.position.z+=Math.cos(t*.39+e.phase)*dt*.15;p.root.rotation.y=Math.sin(t*.4+e.phase)*.5;}}
}
function updateLeaves(t){const target=player.root.position;for(let i=0;i<leafData.length;i++){const p=leafData[i];const x=target.x+p.x+Math.sin(t*.4+p.phase)*2;const y=1.4+((p.y+Math.sin(t*p.speed+p.phase)*2+t*p.speed*1.4)%23+23)%23;const z=target.z+p.z+Math.cos(t*.3+p.phase)*2;temp.position.set(x,y,z);temp.rotation.set(Math.sin(t+p.phase),t*.7+p.phase,Math.cos(t*.5+p.phase));temp.scale.set(p.size,p.size*1.8,1);temp.updateMatrix();leafParticles.setMatrixAt(i,temp.matrix);}leafParticles.instanceMatrix.needsUpdate=true;}
function drawMinimap(){const c=$('#minimap'),ctx=c.getContext('2d'),w=c.width,h=c.height;ctx.clearRect(0,0,w,h);ctx.fillStyle='#1d2b30';ctx.fillRect(0,0,w,h);const px=player.root.position.x,pz=player.root.position.z,scale=.66;ctx.save();ctx.translate(w/2,h/2);ctx.rotate(-playerState.yaw);ctx.scale(scale,scale);ctx.translate(-px,-pz);
 ctx.fillStyle='#394344';for(let i=-5;i<=5;i++){ctx.fillRect(i*88-8,-520,16,1040);ctx.fillRect(-520,i*88-8,1040,16);}
 ctx.fillStyle='#778078';for(const b of buildings){ctx.fillRect(b.x-b.w/2,b.z-b.d/2,b.w,b.d);}
 ctx.fillStyle='#24505a';ctx.fillRect(-500,-72,1000,20);
 for(const e of enemies)if(e.alive){ctx.fillStyle=e.alert?'#ff745f':'#d29a59';ctx.beginPath();ctx.arc(e.person.root.position.x,e.person.root.position.z,1.5,0,Math.PI*2);ctx.fill();}
 ctx.fillStyle='#e09d63';ctx.beginPath();ctx.arc(car.position.x,car.position.z,3,0,Math.PI*2);ctx.fill();ctx.restore();
 ctx.beginPath();ctx.moveTo(w/2,h/2-7);ctx.lineTo(w/2-5,h/2+5);ctx.lineTo(w/2+5,h/2+5);ctx.closePath();ctx.fillStyle='#74eee0';ctx.fill();ctx.strokeStyle='#071316';ctx.lineWidth=1;ctx.stroke();
}
function updateHUD(dt){$('#hp-text').textContent=Math.ceil(playerState.health);$('#hp-bar').style.width=`${playerState.health}%`;$('#stamina-bar').style.width=`${playerState.stamina}%`;$('#ammo-count').textContent=playerState.ammo;$('#reserve-count').textContent=playerState.reserve;const stars=Math.ceil(playerState.heat);$('#stars').innerHTML=Array.from({length:5},(_,i)=>`<span class="${i<stars?'lit':''}">${i<stars?'★':'◇'}</span>`).join(' ');
 const near=!playerState.inCar&&player.root.position.distanceTo(car.position)<5.2;$('#interact-prompt').classList.toggle('visible',near);$('#interact-prompt span').textContent=playerState.inCar?'EXIT VEHICLE':'GET IN';
 const missionMeter=playerState.mission===0?(near?35:Math.min(30,player.root.position.distanceTo(car.position)<12?20:4)):playerState.mission===1?Math.round(enemies.filter(e=>!e.alive).length/7*100):Math.min(100,Math.round(Math.max(0,1-player.root.position.distanceTo(new THREE.Vector3(0,0,-190))/190)*100));$('#mission-progress').style.width=`${missionMeter}%`;
 if(playerState.mission===2&&player.root.position.distanceTo(new THREE.Vector3(0,0,-190))<22){playerState.mission=3;$('#mission-title').textContent='YOU MADE IT OUT';$('#mission-copy').textContent='The city keeps its secrets. Tonight, you keep yours.';$('#mission-step').innerHTML='03 <i>/</i> 03';$('#objective-hint').innerHTML='MISSION COMPLETE <b>✓</b>';$('#mission-progress').style.width='100%';toast('MISSION COMPLETE · FREE ROAM UNLOCKED');}
 if(playerState.damageTimer>0){playerState.damageTimer-=dt;$('#damage-flash').classList.add('hit');}else $('#damage-flash').classList.remove('hit');
 if(toastTimer>0){toastTimer-=dt;if(toastTimer<=0)$('#toast').classList.remove('show');}
 $('#district-label').textContent=Math.abs(player.root.position.z+62)<35?'VESPUCCI CANALS':player.root.position.z<-130?'VINEWOOD HILLS':Math.abs(player.root.position.x)<80?'LA PUERTA':'DOWNTOWN';$('#location-name').textContent=player.root.position.z<-130?'VINEWOOD HILLS':Math.abs(player.root.position.z+62)<35?'VESPUCCI CANALS':'LA PUERTA';
}

