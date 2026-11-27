// Tema, fonte e escala de interface do TechStart.
(function () {
  var THEME_KEY = "techstart_theme";
  var FONT_KEY = "techstart_font";
  var SCALE_KEY = "techstart_font_scale";
  var MUSIC_KEY = "techstart_music";
  var root = document.documentElement;
  var themeScriptUrl = document.currentScript ? document.currentScript.src : "";
  var savedMusicPreference = readStorage(MUSIC_KEY);
  var musicEnabled = savedMusicPreference !== "off";
  var musicButton = null;
  var audioLoadPromise = null;
  var hasUserInteracted = false;
  if (savedMusicPreference !== "on" && savedMusicPreference !== "off") {
    saveStorage(MUSIC_KEY, "on");
  }
  var FONTS = [
    { id: "press-start", label: "Press Start 2P", short: "PS2P" },
    { id: "geist-pixel", label: "Geist Pixel", short: "Geist" },
    { id: "silkscreen", label: "Silkscreen", short: "Silk" },
    { id: "space-grotesk", label: "Space Grotesk", short: "Space" }
  ];
  var SCALES = [0.85, 0.92, 1, 1.1, 1.2, 1.3];

  function readStorage(key) {
    try { return window.localStorage.getItem(key); } catch (error) { return null; }
  }
  function saveStorage(key, value) {
    try { window.localStorage.setItem(key, String(value)); } catch (error) {}
  }
  function loadRetroAudio() {
    if (window.TechStartRetroAudio) return Promise.resolve(window.TechStartRetroAudio);
    if (audioLoadPromise) return audioLoadPromise;

    var script = document.createElement("script");
    script.async = true;
    script.dataset.techstartRetroAudio = "true";
    script.src = new URL("retro-audio.js", themeScriptUrl).href;
    audioLoadPromise = new Promise(function (resolve, reject) {
      script.onload = function () {
        if (!window.TechStartRetroAudio) {
          reject(new Error("O motor de áudio retrô não foi inicializado."));
          return;
        }
        resolve(window.TechStartRetroAudio);
      };
      script.onerror = function () {
        reject(new Error("Não foi possível carregar shared/retro-audio.js."));
      };
      document.head.appendChild(script);
    });
    return audioLoadPromise;
  }
  function updateMusicButton() {
    if (!musicButton) return;
    var icon = musicButton.querySelector(".pxi");
    if (icon) {
      icon.className = "pxi pxi-music" + (musicEnabled ? " retro-music-pulse" : "");
    }
    musicButton.classList.toggle("is-music-on", musicEnabled);
    var label = musicEnabled ? "Desativar música" : "Ativar música";
    musicButton.setAttribute("aria-label", label);
    musicButton.setAttribute("title", label);
  }
  function startMusic() {
    if (!musicEnabled) return false;
    if (!window.TechStartRetroAudio) {
      loadRetroAudio().then(function (audio) {
        if (musicEnabled && hasUserInteracted && !audio.start()) {
          console.warn("A reprodução de áudio não está disponível neste navegador.");
        }
      }).catch(function (error) {
        console.error("Não foi possível iniciar a música retrô:", error);
      });
      return false;
    }
    var started = window.TechStartRetroAudio.start();
    if (!started) {
      console.warn("A Web Audio API não está disponível neste navegador.");
    }
    return started;
  }
  function removeFirstInteractionListeners() {
    document.removeEventListener("pointerdown", handleFirstInteraction, true);
    document.removeEventListener("keydown", handleFirstInteraction, true);
  }
  function handleFirstInteraction(event) {
    if (event.target && event.target.closest && event.target.closest("#music-toggle")) return;
    hasUserInteracted = true;
    removeFirstInteractionListeners();
    if (musicEnabled) startMusic();
  }
  function setMusicEnabled(enabled, persist) {
    musicEnabled = enabled === true || enabled === "on";
    if (persist !== false) saveStorage(MUSIC_KEY, musicEnabled ? "on" : "off");
    updateMusicButton();
    if (musicEnabled) {
      if (hasUserInteracted) startMusic();
    } else if (window.TechStartRetroAudio) {
      window.TechStartRetroAudio.stop();
    }
    return musicEnabled;
  }
  function mountOverworldSky() {
    if (!document.body || document.getElementById("overworld-sky")) return;
    var sky = document.createElement("div");
    sky.id = "overworld-sky";
    sky.className = "overworld-sky";
    if (!document.querySelector(".barra_lateral")) {
      sky.classList.add("overworld-sky--floating-controls");
    }
    sky.setAttribute("aria-hidden", "true");

    var sun = document.createElement("div");
    sun.className = "overworld-sun";
    sky.appendChild(sun);

    for (var index = 1; index <= 6; index += 1) {
      var cloud = document.createElement("div");
      cloud.className = "overworld-cloud overworld-cloud--" + index;
      sky.appendChild(cloud);
    }

    var hills = document.createElement("div");
    hills.className = "overworld-hills";
    sky.appendChild(hills);
    document.body.insertBefore(sky, document.body.firstChild);
  }
  function currentTheme() {
    return root.getAttribute("data-theme") === "light" ? "light" : "dark";
  }
  function currentFont() {
    var saved = readStorage(FONT_KEY);
    return FONTS.some(function (font) { return font.id === saved; }) ? saved : "press-start";
  }
  function currentScale() {
    var parsed = parseFloat(readStorage(SCALE_KEY));
    return SCALES.indexOf(parsed) !== -1 ? parsed : 1;
  }
  function applyTheme(theme) {
    var normalized = theme === "light" ? "light" : "dark";
    root.setAttribute("data-theme", normalized);
    var button = document.getElementById("theme-toggle");
    if (!button) return;
    var isLight = normalized === "light";
    var icon = button.querySelector(".pxi");
    if (icon) icon.className = "pxi " + (isLight ? "pxi-moon" : "pxi-sun");
    var text = button.querySelector(".menu-label");
    if (text) text.textContent = isLight ? "Tema escuro" : "Tema claro";
    var label = isLight ? "Mudar para o tema escuro" : "Mudar para o tema claro";
    button.setAttribute("aria-label", label);
    button.setAttribute("title", label);
  }
  function applyFont(fontId) {
    var font = FONTS.find(function (item) { return item.id === fontId; }) || FONTS[0];
    root.setAttribute("data-font", font.id);
    var button = document.getElementById("font-cycle-btn");
    if (button) {
      var label = button.querySelector(".menu-label");
      if (label) label.textContent = "Fonte: " + font.short;
      var title = "Alterar fonte (Atual: " + font.label + ")";
      button.setAttribute("title", title);
      button.setAttribute("aria-label", title);
    }
  }
  function applyScale(scale) {
    var valid = SCALES.indexOf(scale) !== -1 ? scale : 1;
    root.style.setProperty("--font-scale", String(valid));
    var decButton = document.getElementById("font-dec-btn");
    var incButton = document.getElementById("font-inc-btn");
    var index = SCALES.indexOf(valid);
    if (decButton) decButton.disabled = index <= 0;
    if (incButton) incButton.disabled = index >= SCALES.length - 1;
  }
  function cycleFont() {
    var index = FONTS.findIndex(function (font) { return font.id === currentFont(); });
    var next = FONTS[(index + 1) % FONTS.length];
    saveStorage(FONT_KEY, next.id);
    applyFont(next.id);
  }
  function changeScale(delta) {
    var index = SCALES.indexOf(currentScale());
    var nextIndex = Math.min(SCALES.length - 1, Math.max(0, index + delta));
    var nextScale = SCALES[nextIndex];
    saveStorage(SCALE_KEY, nextScale);
    applyScale(nextScale);
  }
  function mountControls() {
    mountOverworldSky();
    if (document.getElementById("theme-toggle")) return;
    var sidebar = document.querySelector(".barra_lateral");
    var fontButton = document.createElement("button");
    fontButton.type = "button";
    fontButton.id = "font-cycle-btn";
    fontButton.addEventListener("click", cycleFont);
    var decButton = document.createElement("button");
    decButton.type = "button";
    decButton.id = "font-dec-btn";
    decButton.setAttribute("aria-label", "Diminuir fonte");
    decButton.setAttribute("title", "Diminuir fonte");
    decButton.addEventListener("click", function () { changeScale(-1); });
    var incButton = document.createElement("button");
    incButton.type = "button";
    incButton.id = "font-inc-btn";
    incButton.setAttribute("aria-label", "Aumentar fonte");
    incButton.setAttribute("title", "Aumentar fonte");
    incButton.addEventListener("click", function () { changeScale(1); });
    musicButton = document.createElement("button");
    musicButton.type = "button";
    musicButton.id = "music-toggle";
    musicButton.addEventListener("click", function () {
      hasUserInteracted = true;
      removeFirstInteractionListeners();
      setMusicEnabled(!musicEnabled, true);
    });
    var themeButton = document.createElement("button");
    themeButton.type = "button";
    themeButton.id = "theme-toggle";
    themeButton.className = "theme-toggle";
    themeButton.addEventListener("click", function () {
      var next = currentTheme() === "light" ? "dark" : "light";
      saveStorage(THEME_KEY, next);
      applyTheme(next);
    });

    if (sidebar) {
      var group = document.createElement("div");
      group.className = "font-controls-group";
      fontButton.className = "a11y-menu-btn a11y-menu-btn--full";
      fontButton.innerHTML = '<span class="pxi pxi-font" aria-hidden="true"></span><span class="menu-label"></span>';
      var sizeRow = document.createElement("div");
      sizeRow.className = "font-size-row";
      decButton.className = "a11y-menu-btn";
      decButton.innerHTML = '<span class="pxi pxi-font-dec" aria-hidden="true"></span><span class="menu-label">Diminuir fonte</span>';
      incButton.className = "a11y-menu-btn";
      incButton.innerHTML = '<span class="pxi pxi-font-inc" aria-hidden="true"></span><span class="menu-label">Aumentar fonte</span>';
      sizeRow.appendChild(decButton);
      sizeRow.appendChild(incButton);
      group.appendChild(fontButton);
      group.appendChild(sizeRow);
      musicButton.className = "theme-toggle theme-toggle--menu music-toggle--menu";
      musicButton.innerHTML = '<span class="pxi pxi-music" aria-hidden="true"></span><span class="menu-label">Música</span>';
      themeButton.classList.add("theme-toggle--menu");
      themeButton.innerHTML = '<span class="pxi pxi-sun" aria-hidden="true"></span><span class="menu-label"></span>';

      var settingsMenu = document.createElement("div");
      settingsMenu.className = "settings-menu";
      var settingsButton = document.createElement("button");
      settingsButton.type = "button";
      settingsButton.id = "settings-toggle";
      settingsButton.className = "settings-toggle";
      settingsButton.setAttribute("aria-controls", "settings-popover");
      settingsButton.setAttribute("aria-expanded", "false");
      settingsButton.setAttribute("aria-label", "Abrir ajustes");
      settingsButton.setAttribute("title", "Ajustes");
      settingsButton.innerHTML = '<span class="pxi pxi-settings" aria-hidden="true"></span><span class="menu-label">Ajustes</span>';

      var settingsPopover = document.createElement("div");
      settingsPopover.id = "settings-popover";
      settingsPopover.className = "settings-popover";
      settingsPopover.setAttribute("role", "group");
      settingsPopover.setAttribute("aria-label", "Ajustes");
      settingsPopover.appendChild(group);
      settingsPopover.appendChild(musicButton);
      settingsPopover.appendChild(themeButton);
      settingsMenu.appendChild(settingsButton);
      settingsMenu.appendChild(settingsPopover);

      function setSettingsMenuOpen(isOpen) {
        settingsMenu.classList.toggle("is-open", isOpen);
        settingsButton.setAttribute("aria-expanded", String(isOpen));
        settingsButton.setAttribute("aria-label", isOpen ? "Fechar ajustes" : "Abrir ajustes");
      }

      settingsButton.addEventListener("click", function () {
        setSettingsMenuOpen(!settingsMenu.classList.contains("is-open"));
      });
      document.addEventListener("pointerdown", function (event) {
        if (settingsMenu.classList.contains("is-open") && !settingsMenu.contains(event.target)) {
          setSettingsMenuOpen(false);
        }
      });
      document.addEventListener("keydown", function (event) {
        if (event.key === "Escape" && settingsMenu.classList.contains("is-open")) {
          setSettingsMenuOpen(false);
          settingsButton.focus();
        }
      });

      var logout = sidebar.querySelector("#botao_sair");
      sidebar.insertBefore(settingsMenu, logout || null);
    } else {
      var bar = document.createElement("div");
      bar.className = "a11y-floating-bar";
      musicButton.className = "a11y-control-btn";
      musicButton.innerHTML = '<span class="pxi pxi-music" aria-hidden="true"></span>';
      fontButton.className = "a11y-control-btn";
      fontButton.innerHTML = '<span class="pxi pxi-font" aria-hidden="true"></span>';
      decButton.className = "a11y-control-btn";
      decButton.innerHTML = '<span class="pxi pxi-font-dec" aria-hidden="true"></span>';
      incButton.className = "a11y-control-btn";
      incButton.innerHTML = '<span class="pxi pxi-font-inc" aria-hidden="true"></span>';
      themeButton.innerHTML = '<span class="pxi pxi-sun" aria-hidden="true"></span>';
      bar.appendChild(fontButton);
      bar.appendChild(decButton);
      bar.appendChild(incButton);
      bar.appendChild(musicButton);
      bar.appendChild(themeButton);
      document.body.appendChild(bar);
    }
    applyTheme(currentTheme());
    applyFont(currentFont());
    applyScale(currentScale());
    updateMusicButton();
  }

  applyTheme(readStorage(THEME_KEY) === "light" ? "light" : "dark");
  applyFont(currentFont());
  applyScale(currentScale());
  document.addEventListener("pointerdown", handleFirstInteraction, true);
  document.addEventListener("keydown", handleFirstInteraction, true);
  loadRetroAudio().catch(function (error) {
    console.error("Não foi possível carregar a música retrô:", error);
  });
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", mountControls);
  } else {
    mountControls();
  }
  window.addEventListener("storage", function (event) {
    if (event.key === THEME_KEY) applyTheme(event.newValue);
    if (event.key === FONT_KEY) applyFont(event.newValue);
    if (event.key === SCALE_KEY) applyScale(parseFloat(event.newValue));
    if (event.key === MUSIC_KEY) {
      setMusicEnabled(event.newValue !== "off", false);
    }
  });
  window.TechStartTheme = {
    get: currentTheme,
    set: function (theme) { saveStorage(THEME_KEY, theme); applyTheme(theme); },
    cycleFont: cycleFont,
    changeScale: changeScale
  };
  window.TechStartMusic = {
    get: function () { return musicEnabled; },
    set: function (enabled) { return setMusicEnabled(enabled, true); },
    toggle: function () { return setMusicEnabled(!musicEnabled, true); }
  };
})();
