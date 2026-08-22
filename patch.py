import re

with open("index.html", "r", encoding="utf-8") as f:
    html = f.read()

# 1. Fix the encoding of Â· in the eyebrow
html = html.replace("Chennai, Tamil Nadu Â· Available for opportunities", "Chennai, Tamil Nadu &middot; Available for opportunities")

# 2. Add RTOS to Firmware Dev
html = html.replace("{label:'Firmware Dev', icon:'images/skills/firmwaredev.png'}", "{label:'Firmware Dev', icon:'images/skills/firmwaredev.png', subSkills:[{label:'RTOS', icon:'https://api.iconify.design/mdi:timer-outline.svg?color=%23ffffff'}]}")

# 3. Add Hamburger Menu HTML
hamburger_html = """<a class="nav-brand" href="#top">Harsha Vardhan R</a>
    <!-- Hamburger button: hidden on desktop, shown on mobile -->
    <button class="nav-hamburger" id="navHamburger" aria-label="Open menu" aria-expanded="false">
      <span></span><span></span><span></span>
    </button>
    <div class="nav-links" id="navLinks">
      <a href="#top" onclick="closeNavMenu()">Home</a>
      <a href="#projects" onclick="closeNavMenu()">Projects</a>
      <a href="#achievements-section" onclick="closeNavMenu()">Achievements</a>
      <a href="#education" onclick="closeNavMenu()">Education</a>
      <a href="#skills-section" onclick="closeNavMenu()">Skills</a>
      <a href="https://github.com/vardhan2027" target="_blank" class="btn-github" onclick="closeNavMenu()">
        <img src="images/github.png" alt="GitHub">
        GitHub
      </a>
    </div>"""
html = re.sub(r'<a class="nav-brand" href="#top">Harsha Vardhan R</a>\s*<div class="nav-links">\s*<a href="#top">Home</a>\s*<a href="#projects">Projects</a>\s*<a href="#achievements-section">Achievements</a>\s*<a href="#education">Education</a>\s*<a href="#skills-section">Skills</a>\s*<a href="https://github.com/vardhan2027" target="_blank" class="btn-github">\s*<img src="images/github.png" alt="GitHub">\s*GitHub\s*</a>\s*</div>', hamburger_html, html)

# 4. Inject Scroll Guard
html = html.replace("window.addEventListener('scroll', function() {", "window.addEventListener('scroll', function() {\n    if (window.innerWidth <= 768) return; // CRITICAL: disable parallax on mobile to prevent image bleeding")

# 5. Inject Mobile Skills before init()
mobile_skills_js = """
  // Mobile Skills Tech Tree UI Generator
  window.buildMobileSkills = function() {
    var container = document.getElementById('kg');
    if (!container) return;
    var mobileHtml = '<div class="mobile-skills-accordion">';
    DOMAINS.forEach(function(domain, dIdx) {
      mobileHtml += '<div class="mobile-domain-group">';
      mobileHtml += '  <h3 class="mobile-domain-title">' + domain.label + '</h3>';
      mobileHtml += '  <div class="mobile-skill-chips">';
      if (domain.skills) {
        domain.skills.forEach(function(skill) {
          mobileHtml += '    <div class="mobile-skill-chip">';
          mobileHtml += '      <img src="' + skill.icon + '" alt="' + skill.label + '">';
          mobileHtml += '      <span>' + skill.label + '</span>';
          mobileHtml += '    </div>';
          if (skill.subSkills) {
            mobileHtml += '    <div class="mobile-subskill-group">';
            skill.subSkills.forEach(function(sub) {
              mobileHtml += '      <div class="mobile-subskill-chip">';
              mobileHtml += '        <span class="mobile-subskill-branch">└</span>';
              mobileHtml += '        <img src="' + sub.icon + '" alt="' + sub.label + '">';
              mobileHtml += '        <span>' + sub.label + '</span>';
              mobileHtml += '      </div>';
            });
            mobileHtml += '    </div>';
          }
        });
      }
      mobileHtml += '  </div></div>';
    });
    mobileHtml += '</div>';
    container.innerHTML = mobileHtml;
  };
  if (window.innerWidth <= 768) {
    buildMobileSkills();
    return; // Skip D3 completely on mobile
  }
"""
html = html.replace('try { init(); } catch(e) {}', mobile_skills_js + '\n  try { init(); } catch(e) {}')

# 6. Append Hamburger & Cert Tap JS at the end
end_scripts = """
<script id="hamburger-js">
// Hamburger menu - mobile only, desktop completely unaffected
(function() {
  'use strict';
  window.closeNavMenu = function() {
    var links = document.getElementById('navLinks');
    var btn   = document.getElementById('navHamburger');
    if (links) links.classList.remove('open');
    if (btn)   { btn.classList.remove('open'); btn.setAttribute('aria-expanded', 'false'); }
  };
  document.addEventListener('DOMContentLoaded', function() {
    var btn   = document.getElementById('navHamburger');
    var links = document.getElementById('navLinks');
    var navInner = document.querySelector('.nav-inner');
    if (!btn || !links) return;
    btn.addEventListener('click', function(e) {
      e.stopPropagation();
      var isOpen = links.classList.toggle('open');
      btn.classList.toggle('open', isOpen);
      btn.setAttribute('aria-expanded', String(isOpen));
    });
    document.addEventListener('click', function() {
      window.closeNavMenu();
    });
    if (navInner) {
      navInner.addEventListener('click', function(e) {
        e.stopPropagation();
      });
    }
  });
})();
</script>

<script id="cert-tap-js">
// Mobile Cert Card: Tap-to-flip, tap outside/same to close
(function() {
  'use strict';
  if (window.innerWidth > 768) return;
  var flippedCard = null;
  function flipCard(card) {
    if (flippedCard && flippedCard !== card) {
      flippedCard.classList.remove('tapped');
    }
    card.classList.toggle('tapped');
    flippedCard = card.classList.contains('tapped') ? card : null;
  }
  function attachTapListeners() {
    document.querySelectorAll('.cert-card--flip').forEach(function(card) {
      card.addEventListener('click', function(e) {
        e.stopPropagation();
        flipCard(card);
      });
    });
    document.addEventListener('click', function() {
      if (flippedCard) {
        flippedCard.classList.remove('tapped');
        flippedCard = null;
      }
    });
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', attachTapListeners);
  } else {
    attachTapListeners();
  }
})();
</script>
"""
html = html.replace('</body>', end_scripts + '\n</body>')

with open("index.html", "w", encoding="utf-8") as f:
    f.write(html)
print("index.html successfully updated")
