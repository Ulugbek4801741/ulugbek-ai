"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs/promises");
const os=require("node:os");
const path=require("node:path");
const {createLanguageCognition,trustedSource}=require("../modules/language-cognition");

test("explicitly consented voice samples train language patterns but never factual retrieval",async t=>{
 const dataDir=await fs.mkdtemp(path.join(os.tmpdir(),"ulugbek-voice-cognition-"));
 t.after(async()=>fs.rm(dataDir,{recursive:true,force:true}));
 const engine=createLanguageCognition({dataDir});
 const source="user://voice/"+"a".repeat(64);
 const entry={title:"Consented voice",content:Array.from({length:18},(_,i)=>"O‘zbek tilida gapirish mashqi yangi so‘zlarni va grammatik tuzilishni yaxshilaydi "+i+".").join(" "),source,language:"uz",status:"pending-review",agent:"UserVoiceLanguageLearningAgent",quality:"user-consented-voice-transcript",factualUseAllowed:false};
 assert.equal(trustedSource(source,entry),true);
 const result=await engine.trainFromEntries([entry]);
 assert.equal(result.addedSources,1);
 assert.equal(engine.status().factualAutoApproval,false);
 assert.equal(engine.status().unreviewedTextUsedOnlyForLanguagePatterns,true);
});
