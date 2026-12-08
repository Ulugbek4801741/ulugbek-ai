(()=>{"use strict";
const panel=document.getElementById("core-agent");
const input=document.getElementById("message");
const form=document.getElementById("chat-form");
if(!panel||!input||!form)return;
panel.addEventListener("click",event=>{
 const button=event.target.closest("button[data-core-prompt]");
 if(!button)return;
 input.value=button.dataset.corePrompt||"";
 input.dispatchEvent(new Event("input",{bubbles:true}));
 input.focus();
 form.requestSubmit();
});
})();