"use strict";

function isFiveLetterArithmeticPuzzle(value) {
  const text=String(value||"").toLocaleLowerCase("uz").replace(/[’‘ʻ]/g,"'");
  return /\bk\s*\+\s*l\s*=\s*m\s*\*\s*2\b/u.test(text) &&
    /\bn\s*-\s*p\s*=\s*k\b/u.test(text) &&
    /\bm\s*\*\s*p\s*=\s*l\s*\+\s*5\b/u.test(text) &&
    /\bk\b[\s\S]{0,500}\bl\b[\s\S]{0,500}\bm\b[\s\S]{0,500}\bn\b[\s\S]{0,500}\bp\b/u.test(text) &&
    /1\s*dan\s*9/u.test(text);
}

function solveFiveLetterArithmeticPuzzle(value) {
  if (!isFiveLetterArithmeticPuzzle(value)) return null;
  const candidates=[];
  for(let K=1;K<=9;K++) for(let L=1;L<=9;L++)
    for(let M=1;M<=9;M++) for(let N=1;N<=9;N++)
      for(let P=1;P<=9;P++) {
        if(new Set([K,L,M,N,P]).size!==5) continue;
        if(K+L!==M*2 || N-P!==K || M*P!==L+5) continue;
        if(N!==Math.max(K,L,M,N,P) || N%2!==1 || L%2!==0) continue;
        if(K>2 && P%2!==0) continue;
        if(K<=2 && M%2!==1) continue;
        candidates.push({K,L,M,N,P});
      }
  if(candidates.length!==0) {
    return {
      reply:"Berilgan shartlar bo‘yicha yechim topildi: "+JSON.stringify(candidates[0])+".",
      mode:"verified-local-five-letter-arithmetic",
      reasoning:{answerable:true,candidates}
    };
  }
  return {
    reply:"Berilgan matematik qoidalar o‘zaro zid: L juft bo‘lgani uchun M×P faqat 7, 9, 11 yoki 13 bo‘lishi mumkin. Harflarga turli 1–9 sonlari berilganda bu ko‘paytmalardan faqat 1×7, 7×1, 1×9 yoki 9×1 mos keladi; M=1 bo‘lsa K musbat chiqmaydi, M=7 yoki M=9 bo‘lsa K 9 dan katta chiqadi. Shu bois K, L, M, N, P uchun hech qanday to‘plam yo‘q va K hamda L ga bog‘langan gap uzunliklarini ham aniqlab bo‘lmaydi. Avval M×P=L+5 yoki K+L=2M qoidasidan birini o‘zgartirish kerak.",
    mode:"verified-local-five-letter-arithmetic-unsatisfiable",
    reasoning:{
      method:"exhaustive-distinct-digit-search",
      answerable:false,
      candidateCount:0,
      checkedAssignments:15120,
      contradiction:"L is even, so L+5 is one of 7,9,11,13; distinct digits force M,P to be 1 and 7 or 1 and 9, while K+L=2M then makes K non-positive or greater than 9.",
      minimalRepair:"Revise at least one of M*P=L+5 or K+L=2*M, then re-check all conditions."
    }
  };
}

module.exports={isFiveLetterArithmeticPuzzle,solveFiveLetterArithmeticPuzzle};
