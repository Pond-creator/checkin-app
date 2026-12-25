// 🎫 บัตรประจำตัว — ใช้ร่วมกันทุกหน้า (ต้องโหลดก่อนสคริปต์ของหน้า)
// มีบัตรแล้วใช้เลย / ไม่มีหรือใกล้หมดอายุ ขอใหม่เองจากข้อมูลล็อกอินที่จำไว้ ผู้ใช้ไม่ต้องทำอะไร
// ขอบัตรไม่สำเร็จ = ส่งแบบเดิม ให้เซิร์ฟเวอร์เป็นคนตัดสิน
(function() {
  'use strict';
  var RENEW_BEFORE = 7 * 86400000;
  var pending = null;

  function getSession() { try { return JSON.parse(localStorage.getItem('session') || 'null'); } catch(e) { return null; } }
  function usable(auth) { return !!auth && Number(auth.split('.').slice(-2)[0]) > Date.now() + RENEW_BEFORE; }

  function timedFetch(url, opt, ms) {
    var ctrl = new AbortController();
    var timer = setTimeout(function() { ctrl.abort(); }, ms);
    opt = opt || {}; opt.signal = ctrl.signal;
    return fetch(url, opt).then(function(r) { return r.text(); }).then(
      function(t) { clearTimeout(timer); return t; },
      function(e) { clearTimeout(timer); throw e; });
  }

  // คืนบัตร หรือ '' ถ้าขอไม่ได้
  function get(force) {
    var s = getSession();
    if (!s) return Promise.resolve('');
    if (!force && usable(s.auth)) return Promise.resolve(s.auth);
    if (!s.id || !s.pass) return Promise.resolve('');
    if (pending) return pending;
    pending = timedFetch(SCRIPT_URL + '?action=login&id=' + encodeURIComponent(s.id) + '&pass=' + encodeURIComponent(s.pass) +
        '&token=' + encodeURIComponent(API_TOKEN) + '&t=' + Date.now(), null, 12000)
      .then(function(t) {
        var j = JSON.parse(t), now = getSession();
        if (!j.success || !j.auth || !now || now.id !== s.id) return '';
        now.auth = j.auth;
        try { localStorage.setItem('session', JSON.stringify(now)); } catch(e) {}
        return j.auth;
      })
      .catch(function() { return (!force && s.auth) || ''; })
      .then(function(a) { pending = null; return a; });
    return pending;
  }

  function addTo(url, force) {
    return get(force).then(function(a) { return a ? url + (url.indexOf('?') > -1 ? '&' : '?') + 'auth=' + encodeURIComponent(a) : url; });
  }

  function postOnce(body, force) {
    return get(force).then(function(a) {
      body.auth = a;
      // text/plain = อ่านคำตอบได้จริงโดย GAS ไม่ต้องแก้ (application/json จะติด preflight)
      return timedFetch(SCRIPT_URL, { method:'POST', headers:{ 'Content-Type':'text/plain;charset=utf-8' }, body: JSON.stringify(body) }, 60000);
    }).then(function(t) { return JSON.parse(t); });
  }

  // ok = เซิร์ฟเวอร์ยืนยันว่าบันทึกแล้ว · fail = ไม่ได้บันทึกแน่นอน ส่งใหม่ได้ · unsure = อาจบันทึกแล้ว ห้ามส่งซ้ำเอง
  function post(body) {
    if (navigator.onLine === false) return Promise.resolve({ state:'fail', reason:'ไม่มีอินเทอร์เน็ต กรุณาลองใหม่เมื่อมีสัญญาณ' });
    return postOnce(body, false).then(function(j) {
      return j.error === 'login_required' ? postOnce(body, true) : j;   // ถูกปฏิเสธ = ยังไม่เขียนอะไร ส่งซ้ำได้
    }).then(function(j) {
      if (j.success) return { state:'ok' };
      if (j.error === 'login_required') return { state:'fail', reason:'กรุณาออกจากระบบ แล้วล็อกอินใหม่' };
      return { state:'unsure' };
    }).catch(function() { return { state:'unsure' }; });
  }

  window.CKAuth = { addTo: addTo, post: post };
})();
