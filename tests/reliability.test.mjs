import test from 'node:test';
import assert from 'node:assert/strict';
import { loadApp, project, tick } from './helpers.mjs';

test('app initializes and retains fixed equal/just frequency and explicit-rest timing', () => {
  const app = loadApp();
  try {
    assert.equal(app.errors.length, 0);
    assert.equal(app.api.tuningEngine.frequency('A4','equal'), 440);
    assert.ok(Math.abs(app.api.tuningEngine.frequency('E4','just',{referenceNote:'C4',referenceFrequency:264,tonic:'C'})-330)<1e-9);
    app.api.scoreState.tempo=120;
    app.api.scoreState.events=[{id:1,start:0,duration:1,rest:false,notes:[{note:'A4'}]},{id:2,start:4,duration:1,rest:true,notes:[]},{id:3,start:8,duration:1,rest:false,notes:[{note:'A4'}]}];
    const seq=app.api.scoreSequenceForSide('a');
    assert.deepEqual(Array.from(seq,e=>e.startSeconds),[0,.5,1]);
    assert.deepEqual(Array.from(seq,e=>e.frequencies.length),[1,0,1]);
  } finally { app.close(); }
});

test('rejects malformed score and oversized project without changing the current project', async () => {
  const app=loadApp();
  try {
    app.window.AppConfirm={ask:async()=>true};
    const original=JSON.stringify(app.api.currentSettings());
    const bad=project(app); bad.project.score.events=[{id:1,start:0,duration:1,rest:false,notes:[{note:'<invalid>'}]}];
    assert.equal(app.api.validateProjectDocument(bad).ok,false);
    await app.api.importProjectFile(new File([JSON.stringify(bad)],'bad.json'));
    assert.equal(JSON.stringify(app.api.currentSettings()),original);
    let reads=0; const oversized=new File([' '.repeat(1048577)],'large.json'); oversized.text=async()=>{reads++;return '{}';};
    await app.api.importProjectFile(oversized); assert.equal(reads,0);
    assert.equal(JSON.stringify(app.api.currentSettings()),original);
  } finally { app.close(); }
});

test('legacy missing measureCount opens as four measures; malformed fields never partially apply', () => {
  const app=loadApp(); try {
    const old=project(app); delete old.project.score.measureCount; assert.equal(app.api.validateProjectDocument(old).ok,true);
    for(const corrupt of [p=>p.score.events.push({id:1,start:-1,duration:1,rest:false,notes:[{note:'A4'}]}),p=>p.score.events.push({id:1,start:0,duration:1,rest:false,notes:[]}),p=>p.referenceFrequency='oops',p=>p.abCompare.a.customFrequencies.C4=-1,p=>p.score.events=Array(1025).fill({id:1,start:0,duration:1,rest:true,notes:[]})]) {
      const bad=project(app); corrupt(bad.project); assert.equal(app.api.validateProjectDocument(bad).ok,false);
    }
  } finally { app.close(); }
});

test('slow earlier import cannot overwrite a newer selected project', async()=>{
  const app=loadApp(); try {
    app.window.AppConfirm={ask:async()=>true};
    const a=project(app), b=project(app); a.project.customTuning.name='stale A'; b.project.customTuning.name='latest B';
    let resolveA; const fa=new File(['a'],'a.json'); fa.text=()=>new Promise(resolve=>{resolveA=resolve;});
    const first=app.api.importProjectFile(fa);
    await app.api.importProjectFile(new File([JSON.stringify(b)],'b.json'));
    resolveA(JSON.stringify(a)); await first;
    assert.equal(app.document.querySelector('#customTuningName').value,'latest B');
  } finally { app.close(); }
});

test('JSON filename is editable, persisted, Unicode-safe and preserves extension at the length limit',()=>{
  const app=loadApp(); try {
    const field=app.document.querySelector('#projectFilename'); assert.ok(field);
    field.value='練習/比較'; app.api.exportProjectJson();
    assert.equal(app.downloads[0].filename,'練習-比較.json');
    assert.equal(app.api.currentSettings().projectFilename,'練習/比較');
    assert.match(app.api.sanitizeJsonFilename('音'.repeat(200)),/\.json$/);
    assert.match(app.api.sanitizeWavFilename('音'.repeat(200)),/\.wav$/);
  } finally { app.close(); }
});

test('language button uses EN and JA with current-language destination labels and titles',()=>{
  const app=loadApp();try{
    const button=app.document.querySelector('#languageButton');
    assert.equal(button.textContent,'JA'); assert.equal(button.title,'Switch to Japanese'); assert.equal(button.getAttribute('aria-label'),'Switch to Japanese');
    button.click();assert.equal(button.textContent,'EN');assert.equal(button.title,'英語に切り替え');assert.equal(button.getAttribute('aria-label'),'英語に切り替え');
  }finally{app.close();}
});

test('PCM WAV keeps exact mono 16-bit headers, sample rates and A/B gap',()=>{
 const app=loadApp(); try {
  for(const rate of [44100,48000]) {
   const samples=app.api.buildExportSamples('ab',new Float32Array([.5]),new Float32Array([-.5]),rate,1);
   assert.equal(samples.length,2+Math.round(rate*.6));
   assert.equal(samples[0],.5);assert.equal(samples.at(-1),-.5);
   const bytes=app.api.encodePcm16Wav(samples,rate), view=new DataView(bytes);
   assert.equal(view.getUint16(22,true),1);assert.equal(view.getUint16(34,true),16);assert.equal(view.getUint32(24,true),rate);assert.equal(view.getUint32(40,true),samples.length*2);
  }
 }finally{app.close();}
});

test('WAV export captures both tunings and audio settings before asynchronous rendering; repeated export stays blocked',async()=>{
 const app=loadApp();try{
  const renders=[], scheduled=[];
  class OfflineContext {
   constructor(channels,frames,rate){this.frames=frames;this.rate=rate;this.destination={};}
   createGain(){return {connect(){},gain:{value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}}};}
   createOscillator(){const record={};scheduled.push(record);return {frequency:{setValueAtTime(v){record.frequency=v;}},connect(){},start(){},stop(){},setPeriodicWave(){}};}
   createPeriodicWave(){return {};}
   startRendering(){return new Promise(resolve=>renders.push(()=>resolve({getChannelData:()=>new Float32Array(this.frames)})));}
  }
  app.window.OfflineAudioContext=OfflineContext;
  app.api.scoreState.events=[{id:1,start:0,duration:1,rest:false,notes:[{note:'A4'}]}];
  app.document.querySelector('#wavTarget').value='ab';
  app.document.querySelector('#abBType').value='equal'; app.document.querySelector('#abBReferenceFrequency').value='432';
  const pending=app.api.exportScoreWav(); await tick();
  app.document.querySelector('#abBReferenceFrequency').value='444'; app.api.renderScore();
  assert.equal(app.document.querySelector('#exportWavButton').disabled,true);
  await app.api.exportScoreWav(); assert.equal(renders.length,1);
  renders.shift()();await tick();assert.equal(renders.length,1);renders.shift()();await pending;
  assert.deepEqual(scheduled.map(r=>r.frequency),[440,432]);assert.equal(app.downloads.length,1);
 }finally{app.close();}
});

test('cancel leaves project and JSON filename untouched, then the same file can be imported',async()=>{
 const app=loadApp();try{
  const incoming=project(app);incoming.project.projectFilename='保存名';incoming.project.customTuning.name='Imported';
  const file=new File([JSON.stringify(incoming)],'project.json'),original=JSON.stringify(app.api.currentSettings());
  app.window.AppConfirm={ask:async()=>false}; await app.api.importProjectFile(file);assert.equal(JSON.stringify(app.api.currentSettings()),original);
  app.window.AppConfirm={ask:async()=>true};await app.api.importProjectFile(file);assert.equal(app.document.querySelector('#projectFilename').value,'保存名');
  const roundTrip=project(app);assert.equal(app.api.validateProjectDocument(roundTrip).ok,true);
  assert.equal(JSON.parse(app.window.localStorage.getItem('tuning-compare:settings')).projectFilename,'保存名');
 }finally{app.close();}
});

test('legacy omissions reset to clean defaults, not previous custom values',async()=>{
 const app=loadApp();try{
  const incoming=project(app); delete incoming.project.projectFilename;delete incoming.project.score.measureCount;delete incoming.project.abCompare;delete incoming.project.customFrequencies;
  app.document.querySelector('#projectFilename').value='old';app.api.tuningEngine.custom.C4=500;app.document.querySelector('#abBReferenceFrequency').value='444';app.api.scoreState.measureCount=16;
  app.window.AppConfirm={ask:async()=>true};await app.api.importProjectFile(new File([JSON.stringify(incoming)],'legacy.json'));
  assert.equal(app.document.querySelector('#projectFilename').value,'tuning-compare-project');assert.equal(app.api.scoreState.measureCount,4);
  assert.equal(app.document.querySelector('#abBReferenceFrequency').value,'440');assert.ok(app.api.tuningEngine.custom.C4<300);
 }finally{app.close();}
});

test('older confirmation cannot apply after a newer selection or overwrite its status',async()=>{
 const app=loadApp();try{
  const a=project(app),b=project(app);a.project.customTuning.name='old';b.project.customTuning.name='new';let finishFirst;
  app.window.AppConfirm={ask:()=>new Promise(resolve=>{finishFirst=resolve;})};
  const first=app.api.importProjectFile(new File([JSON.stringify(a)],'a.json'));await tick();
  app.window.AppConfirm={ask:async()=>true};await app.api.importProjectFile(new File([JSON.stringify(b)],'b.json'));
  finishFirst(true);await first;assert.equal(app.document.querySelector('#customTuningName').value,'new');
 }finally{app.close();}
});

test('invalid fields including unavailable roots and duplicate identifiers are rejected',()=>{
 const app=loadApp();try{
  for(const mutate of [p=>p.abCompare.root='A5',p=>p.score.events=[{id:1,start:0,duration:1,rest:true,notes:[]},{id:1,start:1,duration:1,rest:true,notes:[]}],p=>p.score.events=[{id:1,start:0,duration:1,rest:false,notes:[{note:'A4',display:'C4',accidental:'natural'}]}],p=>p.wavExport.sampleRate=96000]){
   const bad=project(app);mutate(bad.project);assert.equal(app.api.validateProjectDocument(bad).ok,false);
  }
 }finally{app.close();}
});

test('partial legacy chord arrays fill omitted values from defaults instead of current edits',async()=>{
 const app=loadApp();try{
  const incoming=project(app),defaults=JSON.parse(JSON.stringify(incoming.project));incoming.project.chordFrequencies=['220'];incoming.project.chordEnabled=[true];
  app.document.querySelectorAll('.chord-frequency').forEach(input=>input.value='999');app.document.querySelectorAll('.chord-enabled').forEach(input=>input.checked=false);
  app.window.AppConfirm={ask:async()=>true};await app.api.importProjectFile(new File([JSON.stringify(incoming)],'legacy.json'));
  assert.deepEqual(Array.from(app.document.querySelectorAll('.chord-frequency'),input=>input.value),['220',...defaults.chordFrequencies.slice(1)]);
  assert.deepEqual(Array.from(app.document.querySelectorAll('.chord-enabled'),input=>input.checked),[true,...defaults.chordEnabled.slice(1)]);
 }finally{app.close();}
});

test('oversized WAV duration is rejected before allocation without deleting the score and permits retry',async()=>{
 const app=loadApp();try{
  let contexts=0;app.window.OfflineAudioContext=class{constructor(){contexts++;throw new Error('Test refuses allocation');}};
  app.api.scoreState.tempo=30;app.document.querySelector('#scoreTempo').value='30';
  // Exceed the editor's length limit without tripping the overlap guard before the WAV budget check.
  app.api.scoreState.events=Array.from({length:1024},(_,i)=>({id:i+1,start:i*4,duration:4,rest:false,notes:[{note:'A4'}]}));
  await app.api.exportScoreWav();assert.equal(contexts,0);assert.equal(app.api.scoreState.events.length,1024);
  assert.match(app.document.querySelector('#wavExportStatus').textContent,/5 minutes/);assert.equal(app.document.querySelector('#exportWavButton').hasAttribute('aria-busy'),false);assert.equal(app.document.querySelector('#exportWavButton').disabled,false);
  app.api.scoreState.events.length=1;await app.api.exportScoreWav();assert.equal(contexts,1);assert.equal(app.downloads.length,0);
 }finally{app.close();}
});

test('WAV budget checks duration and combined peak memory at each supported rate without allocating samples',()=>{
 const app=loadApp();try{
  assert.equal(typeof app.api.wavExportBudget,'function');
  const seq=seconds=>[{startSeconds:0,durationSeconds:seconds,frequencies:[440],rest:false}];
  for(const rate of [44100,48000]){
   const under=app.api.wavExportBudget(seq(120),seq(120),'ab',rate);assert.equal(under.ok,true);assert.equal(under.channels,1);
   const frames=Math.ceil(120.08*rate);assert.equal(under.estimatedBytes,(2*frames)*8+(2*frames+Math.round(rate*.6))*8);
   assert.equal(app.api.wavExportBudget(seq(300.01),seq(300.01),'a',rate).reason,'duration');
   assert.equal(app.api.wavExportBudget(seq(299.99),seq(299.99),'ab',rate).reason,'memory');
  }
  const bound=(256*1024*1024/(32*48000))-.23;
  assert.equal(app.api.wavExportBudget(seq(bound-.01),seq(bound-.01),'ab',48000).ok,true);
  assert.equal(app.api.wavExportBudget(seq(bound+.01),seq(bound+.01),'ab',48000).reason,'memory');
  assert.equal(app.api.wavExportBudget(seq(180),seq(180),'a',48000).ok,true);
  assert.equal(app.api.wavExportBudget(seq(180),seq(180),'ab',48000).reason,'memory');
  assert.equal(app.api.wavExportBudget(seq(180),seq(180),'ab',44100).ok,true);
  assert.equal(app.api.wavExportBudget(seq(1),seq(1),'ab',96000).reason,'format');
 }finally{app.close();}
});

test('mixed valid and out-of-range chord pitches never silently disappear from WAV',async()=>{
 const app=loadApp();try{
  let contexts=0;app.window.OfflineAudioContext=class{constructor(){contexts++;throw new Error('Unexpected allocation');}};
  app.document.querySelector('#abAReferenceFrequency').value='10000';
  app.api.scoreState.events=[{id:1,start:0,duration:1,rest:false,notes:[{note:'A4'},{note:'C6'}]}];
  const before=JSON.stringify(app.api.scoreState.events);await app.api.exportScoreWav();
  assert.equal(contexts,0);assert.equal(app.downloads.length,0);assert.equal(JSON.stringify(app.api.scoreState.events),before);
  assert.match(app.document.querySelector('#wavExportStatus').textContent,/A\/B tuning frequency/);
  assert.equal(app.document.querySelector('#exportWavButton').disabled,false);
 }finally{app.close();}
});

test('compact header actions retain 44px targets and version moves to footer and Help',()=>{
 const app=loadApp();try{
  for(const id of ['languageButton','helpButton']){
   const style=app.window.getComputedStyle(app.document.getElementById(id));
   assert.equal(style.minWidth,'44px',id);assert.equal(style.minHeight,'44px',id);assert.equal(style.flexShrink,'0',id);
  }
  assert.equal(app.document.querySelector('header #versionBadge, header .version-badge'),null);
  const info=app.document.querySelector('[data-bk-about] [data-bk-info]');
  const footer=app.document.querySelector('[data-bk-footer] .footer-meta > span:first-child');
  assert.ok(info && footer);
  assert.equal(footer.innerHTML,'v'+info.dataset.version);
  assert.equal(app.window.getComputedStyle(app.document.querySelector('.brand-name')).display,'flex');
  assert.equal(app.window.getComputedStyle(app.document.querySelector('#brandName')).textOverflow,'ellipsis');
 }finally{app.close();}
});


test('time-signature changes preserve measure positions and confirm data loss before applying',async()=>{
 const app=loadApp();try{
  const note=(id,start)=>({id,start,duration:1,rest:false,notes:[{note:'C4',display:'C4',accidental:'natural'}]});
  app.api.scoreState.events=[note(1,0),note(2,5),note(3,7)];
  app.window.AppConfirm={ask:async()=>false};
  assert.equal(await app.api.setScoreTimeSignature('3/4'),false);
  assert.equal(app.api.scoreState.timeSignature,'4/4');
  assert.deepEqual(app.api.scoreState.events.map(x=>x.start),[0,5,7]);
  app.window.AppConfirm={ask:async()=>true};
  assert.equal(await app.api.setScoreTimeSignature('3/4'),true);
  assert.equal(app.api.scoreState.timeSignature,'3/4');
  assert.deepEqual(app.api.scoreState.events.map(x=>x.start),[0,4]);
  app.api.scoreUndo();
  assert.equal(app.api.scoreState.timeSignature,'4/4');
  assert.deepEqual(app.api.scoreState.events.map(x=>x.start),[0,5,7]);
 }finally{app.close();}
});

test('inserting a note must not delete an overlapping note; 3/4 rejects a four-beat input',()=>{
 const app=loadApp();try{
  app.api.scoreState.events=[{id:1,start:1,duration:1,rest:false,notes:[{note:'C4',display:'C4',accidental:'natural'}]}];
  app.api.setScoreDuration(2);app.api.addScoreInput(0,4);
  assert.equal(app.api.scoreState.events.length,1);
  assert.match(app.document.querySelector('#scoreStatus').textContent,/occupies|重なり/);
  app.api.scoreState.events=[];
  app.api.scoreState.timeSignature='3/4';app.api.scoreState.duration=1;
  app.api.setScoreDuration(4);
  assert.equal(app.api.scoreState.duration,1);
  app.api.scoreState.duration=4;app.api.addScoreInput(0,4);
  assert.equal(app.api.scoreState.events.length,0);
 }finally{app.close();}
});

test('invalid three-quarter project events extending beyond a measure are rejected',()=>{
 const app=loadApp();try{
  const incoming=project(app);
  incoming.project.score.timeSignature='3/4';
  incoming.project.score.events=[{id:1,start:2,duration:2,rest:false,notes:[{note:'C4',display:'C4',accidental:'natural'}]}];
  assert.equal(app.api.validateProjectDocument(incoming).ok,false);
 }finally{app.close();}
});

test('WAV export of only A never renders or checks invalid B',async()=>{
 const app=loadApp();try{
  const rendered=[],frequencies=[];
  app.window.OfflineAudioContext=class {
   constructor(channels,frames,rate){this.frames=frames;this.destination={};rendered.push(rate);}
   createGain(){return {connect(){},gain:{value:0,setValueAtTime(){},exponentialRampToValueAtTime(){}}};}
   createOscillator(){return {frequency:{setValueAtTime(v){frequencies.push(v);}},connect(){},start(){},stop(){},setPeriodicWave(){}};}
   createPeriodicWave(){return {};}
   async startRendering(){return {getChannelData:()=>new Float32Array(this.frames)};}
  };
  app.api.scoreState.events=[{id:1,start:0,duration:1,rest:false,notes:[{note:'A4',display:'A4',accidental:'natural'}]}];
  app.document.querySelector('#wavTarget').value='a';
  app.document.querySelector('#abBReferenceFrequency').value='';
  await app.api.exportScoreWav();
  assert.equal(rendered.length,1);
  assert.deepEqual(frequencies,[440]);
  assert.equal(app.downloads.length,1);
  const seq=s=>[{startSeconds:0,durationSeconds:s,frequencies:[440]}];
  assert.equal(app.api.wavExportBudget(seq(1),seq(301),'a',44100).ok,true);
  assert.equal(app.api.wavExportBudget(seq(301),seq(1),'a',44100).reason,'duration');
 }finally{app.close();}
});

test('stop invalidates a playback request while audio context is resuming',async()=>{
 const app=loadApp();try{
  const engine=app.api.engine;let resume;
  engine.ensureReady=()=>new Promise(resolve=>{resume=resolve;});
  const pending=engine.play([440]);
  engine.stopAll();resume();
  assert.equal(await pending,null);
  assert.equal(engine.voices.size,0);
 }finally{app.close();}
});

test('score keyboard editor enters notes at selected pitch and beat',()=>{
 const app=loadApp();try{
  const svg=app.document.querySelector('#scoreSvg');assert.equal(svg.getAttribute('tabindex'),'0');
  const key=value=>svg.dispatchEvent(new app.window.KeyboardEvent('keydown',{key:value,bubbles:true,cancelable:true}));
  key('Enter');key('ArrowRight');key('ArrowUp');key('Enter');
  assert.equal(app.api.scoreState.events.length,2);
  assert.deepEqual(Array.from(app.api.scoreState.events,event=>event.start),[0,1]);
  assert.deepEqual(Array.from(app.api.scoreState.events,event=>event.notes[0].note),['G4','A4']);
 }finally{app.close();}
});


test('mobile navigation hides the introduction only after a tab tap',()=>{
 const app=loadApp();try{
  app.window.matchMedia=query=>({matches:query==='(max-width:600px)',addEventListener(){}});
  const intro=app.document.querySelector('.page-intro'),badge=app.document.querySelector('.local-badge');
  assert.ok(intro);assert.ok(badge);
  assert.equal(app.document.body.classList.contains('mobile-tabs-visited'),false);
  for(const key of ['compare','score','tuning','sound']){
   app.document.querySelector('[data-mobile-key="'+key+'"]').click();
   assert.equal(app.document.body.classList.contains('mobile-tabs-visited'),true);
   assert.ok(app.document.querySelector('[data-mobile-key="'+key+'"]').classList.contains('is-active'));
  }
 }finally{app.close();}
});

test('project JSON suffix is a fixed label; old filenames with .json are normalized',()=>{
 const app=loadApp();try{
  const input=app.document.querySelector('#projectFilename');
  assert.equal(input.parentElement.querySelector('.filename-extension').textContent,'.json');
  assert.equal(app.document.querySelector('.project-schema'),null);
  assert.equal(app.document.querySelector('#projectFilenameHelp'),null);
  assert.equal(app.document.querySelector('#exportProjectButton svg')?.tagName.toLowerCase(),'svg');
  assert.equal(app.document.querySelector('#importProjectButton svg')?.tagName.toLowerCase(),'svg');
  input.value='保存データ.json';input.dispatchEvent(new app.window.FocusEvent('blur'));
  assert.equal(input.value,'保存データ');
  app.api.exportProjectJson();
  assert.equal(app.downloads.at(-1).filename,'保存データ.json');
 }finally{app.close();}
});

test('treble clefs use embedded vector paths with clear positions apart from time signatures',()=>{
 const app=loadApp();try{
  const svg=app.document.querySelector('#scoreSvg');
  assert.ok(svg.querySelectorAll('path.clef-outline').length>=1);
  assert.equal(svg.querySelectorAll('text.clef').length,0);
  assert.equal(svg.querySelectorAll('text.time-signature').length,2*svg.querySelectorAll('path.clef-outline').length);
  assert.ok(app.document.querySelector('.project-data-actions .project-action-export'));
  assert.ok(app.document.querySelector('.project-data-actions .project-action-import'));
 }finally{app.close();}
});

test('flush pending project edits once and offer a JSON backup after a storage failure', async () => {
  const app=loadApp();
  try {
    const { window:w, document:doc }=app;
    const key='tuning-compare:settings', field=doc.querySelector('#projectFilename');
    const change=value=>{ field.value=value; field.dispatchEvent(new w.Event('input',{bubbles:true})); };
    const leave=()=>w.dispatchEvent(new w.Event('pagehide'));
    change('one'); leave();
    assert.equal(JSON.parse(w.localStorage.getItem(key)).projectFilename,'one');

    w.localStorage.setItem(key,'{"projectFilename":"newer"}');
    leave();
    assert.equal(JSON.parse(w.localStorage.getItem(key)).projectFilename,'newer');

    const write=w.Storage.prototype.setItem;
    w.Storage.prototype.setItem=function(k,v) {
      if(k===key) throw new w.DOMException('Full','QuotaExceededError');
      return write.call(this,k,v);
    };
    change('final edit'); leave();
    assert.equal(doc.querySelector('#autosaveFailure').hidden,false);
    assert.equal(JSON.parse(w.localStorage.getItem(key)).projectFilename,'newer');
    doc.querySelector('#savePendingProject').click();
    assert.equal(JSON.parse(await app.downloads.at(-1).blob.text()).project.projectFilename,'final edit');
    w.Storage.prototype.setItem=write;
    doc.querySelector('#retrySaveProject').click();
    assert.equal(doc.querySelector('#autosaveFailure').hidden,true);
    assert.equal(JSON.parse(w.localStorage.getItem(key)).projectFilename,'final edit');
    assert.deepEqual(app.errors,[]);
  } finally { app.close(); }
});
