// 页面加载时检查登录状态（非登录页）
function themedLoginUrl(){ return window.ThemeState?.withTheme?.('login.html') || 'login.html'; }
document.addEventListener('DOMContentLoaded', function(){
  const token = localStorage.getItem('token');
  // 无 token 直接跳转
  if(!token){ window.location.href=themedLoginUrl(); return; }

  // 简易 JWT 过期检查（不校验签名，仅读取 exp）
  try{
    const parts=token.split('.');
    if(parts.length===3){
      const payload=JSON.parse(atob(parts[1]));
      if(payload?.exp){
        const nowSec=Math.floor(Date.now()/1000);
        if(nowSec>=Number(payload.exp)){
          window.endpoints?.clearSession?.();
          window.location.href=themedLoginUrl();
          return;
        }
      }
    }
  }catch(_){ window.location.href=themedLoginUrl(); }
});
