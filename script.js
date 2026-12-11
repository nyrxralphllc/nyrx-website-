$(window).scroll(function(){
    var scroll=$(window).scrollTop();

    if(scroll >= 10){
        $(".back_to_top").addClass("show_btn");
    } else{
        $('.back_to_top').removeClass("show_btn");
    }
});

AOS.init();

// Sends a form to /api/send (a Vercel function that emails it through Resend).
function sendForm(data, button, status, statusClass, onSuccess) {
    var label = button.innerHTML;
    button.disabled = true;
    button.textContent = 'Sending...';
    status.className = statusClass;
    status.textContent = '';
    fetch('/api/send', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data)
    }).then(function (r) {
        return r.json().catch(function () { return { ok: false }; }).then(function (j) {
            if (!r.ok || !j.ok) throw new Error(j.error || 'Send failed');
        });
    }).then(function () {
        button.disabled = false;
        button.innerHTML = label;
        status.className = statusClass + ' ok';
        onSuccess();
    }, function () {
        button.disabled = false;
        button.innerHTML = label;
        status.className = statusClass + ' error';
        status.textContent = 'Sorry, we couldn’t send this right now. Please call us at +1 718-456-3156 or email info@nyrxatralph.com.';
    });
}

// Contact form
(function () {
    var form = document.getElementById('contactForm');
    if (!form) return;
    var status = document.getElementById('cf-status');
    var button = form.querySelector('button[type="submit"]');

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        var fields = ['cf-name', 'cf-email', 'cf-subject', 'cf-message'];
        var ok = true;
        fields.forEach(function (id) {
            var el = document.getElementById(id);
            var valid = el.value.trim() !== '' && (el.type !== 'email' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(el.value.trim()));
            el.classList.toggle('is-invalid', !valid);
            if (!valid) ok = false;
        });
        if (!ok) {
            status.className = 'form_status error';
            status.textContent = 'Please fill in all required fields with a valid email.';
            return;
        }
        var v = function (id) { return document.getElementById(id).value.trim(); };
        sendForm({
            form: 'contact',
            website: form.querySelector('[name="website"]').value,
            name: v('cf-name'),
            email: v('cf-email'),
            phone: v('cf-phone'),
            subject: v('cf-subject'),
            message: v('cf-message')
        }, button, status, 'form_status', function () {
            form.reset();
            status.textContent = 'Thank you! Your message has been sent. We’ll get back to you soon.';
        });
    });
})();


// Transfer prescriptions form
(function () {
    var form = document.getElementById('transferForm');
    if (!form) return;
    var $ = function (id) { return document.getElementById(id); };
    var all = $('tf-all'), medsWrap = $('tf-meds-wrap'), notes = $('tf-notes');
    var consent = $('tf-consent'), submit = $('tf-submit'), status = $('tf-status');

    $('tf-dob').max = new Date().toISOString().split('T')[0];
    all.addEventListener('change', function () { medsWrap.hidden = all.checked; });
    notes.addEventListener('input', function () { $('tf-count').textContent = notes.value.length; });
    consent.addEventListener('change', function () { submit.disabled = !consent.checked; });

    var digits = function (v) { return v.replace(/\D/g, ''); };
    var checks = {
        'tf-first': function (v) { return v !== ''; },
        'tf-last': function (v) { return v !== ''; },
        'tf-phone': function (v) { return digits(v).length >= 10; },
        'tf-dob': function (v) { return v !== '' && v <= $('tf-dob').max; },
        'tf-email': function (v) { return v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); },
        'tf-pharm': function (v) { return v !== ''; },
        'tf-pharm-phone': function (v) { return digits(v).length >= 10; },
        'tf-meds': function (v) { return all.checked || v !== ''; }
    };

    form.addEventListener('submit', function (e) {
        e.preventDefault();
        var firstBad = null;
        Object.keys(checks).forEach(function (id) {
            var el = $(id), ok = checks[id](el.value.trim());
            el.classList.toggle('is-invalid', !ok);
            if (!ok && !firstBad) firstBad = el;
        });
        if (firstBad) {
            status.className = 'tf_status error';
            status.textContent = 'Please complete the highlighted fields.';
            firstBad.focus();
            return;
        }
        var v = function (id) { return $(id).value.trim(); };
        sendForm({
            form: 'transfer',
            website: form.querySelector('[name="website"]').value,
            first: v('tf-first'),
            last: v('tf-last'),
            phone: v('tf-phone'),
            dob: v('tf-dob'),
            email: v('tf-email'),
            pharmacy: v('tf-pharm'),
            pharmacyPhone: v('tf-pharm-phone'),
            transferAll: all.checked,
            meds: all.checked ? '' : v('tf-meds'),
            notes: v('tf-notes'),
            consent: consent.checked
        }, submit, status, 'tf_status', function () {
            form.reset();
            medsWrap.hidden = true;
            $('tf-count').textContent = '0';
            submit.disabled = true;
            status.textContent = 'Thank you! Your transfer request has been sent. We’ll call you if we need anything else.';
        });
    });
})();


// Service cards: click, tap or press Enter/Space to flip and show details.
(function () {
    var cards = document.querySelectorAll('.flip_card');
    Array.prototype.forEach.call(cards, function (card) {
        var front = card.querySelector('.flip_front');
        var back = card.querySelector('.flip_back');
        var links = back.querySelectorAll('a');
        function toggle() {
            var on = card.classList.toggle('flipped');
            card.setAttribute('aria-pressed', on ? 'true' : 'false');
            front.setAttribute('aria-hidden', on ? 'true' : 'false');
            back.setAttribute('aria-hidden', on ? 'false' : 'true');
            Array.prototype.forEach.call(links, function (a) { a.tabIndex = on ? 0 : -1; });
        }
        card.addEventListener('click', function (e) {
            if (e.target.closest('a')) return;
            toggle();
        });
        card.addEventListener('keydown', function (e) {
            if (e.target !== card) return;
            if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                toggle();
            }
        });
    });
})();
