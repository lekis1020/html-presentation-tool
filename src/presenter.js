(() => {
  "use strict";
  const byId = id => document.getElementById(id);
  const root = document.documentElement;
  const screen = byId("screen");
  const overview = byId("overview");
  const figureView = byId("figure-view");
  const figureImage = byId("figure-image");
  const notes = byId("notes");
  const printSlides = byId("print-slides");
  const slides = [...byId("slides").querySelectorAll(":scope > .slide")];
  if (!slides.length) {
    byId("position").textContent = "슬라이드 없음";
    byId("toolbar").inert = true;
    return;
  }

  const defaultOrder = slides.map((slide, index) => slide.id || String(index + 1));
  const byKey = new Map(slides.map((slide, index) => [defaultOrder[index], slide]));
  const storageKey = "html-presenter:" + (slides[0].dataset.deck || location.pathname);
  const title = slide => slide.querySelector("h1, h2")?.textContent.trim() || slide.id;
  document.title = title(slides[0]).replace(/\s+/g, " ");
  function readSetting(name, fallback) {
    try { return JSON.parse(localStorage.getItem(storageKey + ":" + name)) ?? fallback; }
    catch { return fallback; }
  }
  function writeSetting(name, value) {
    try { localStorage.setItem(storageKey + ":" + name, JSON.stringify(value)); }
    catch { /* A local file can prohibit storage. */ }
  }

  const savedOrder = readSetting("order", null);
  let order = Array.isArray(savedOrder) && savedOrder.length === defaultOrder.length &&
    new Set(savedOrder).size === defaultOrder.length && savedOrder.every(key => byKey.has(key))
    ? savedOrder : [...defaultOrder];
  let slideIndex = 0;
  let stage = 0;
  let elapsed = 0;
  let startedAt = null;
  root.dataset.theme = readSetting("theme", "light") === "dark" ? "dark" : "light";
  root.dataset.matte = readSetting("matte", "");

  const presentations = new Map(slides.map(slide => {
    const panels = [...slide.querySelectorAll(".slide-states > [data-state]")];
    const shared = [...slide.querySelectorAll("[data-reveal]")]
      .filter(item => !item.closest("[data-state]"));
    const choices = panels.length ? panels : [null];
    const stages = choices.flatMap((panel, panelIndex) => {
      const items = [...shared, ...(panel?.querySelectorAll("[data-reveal]") || [])];
      const steps = [...new Set(items.map(item => Number(item.dataset.reveal)))]
        .filter(number => Number.isInteger(number) && number > 0)
        .sort((first, second) => first - second);
      return [0, ...steps].map(step => ({panelIndex, step}));
    });
    return [slide, {panels, stages}];
  }));

  slides.forEach(slide => {
    const {panels, stages} = presentations.get(slide);
    if (!panels.length) return;
    const picker = document.createElement("nav");
    picker.className = "state-picker";
    picker.setAttribute("aria-label", "슬라이드 보기 선택");
    panels.forEach((panel, panelIndex) => {
      const button = document.createElement("button");
      button.textContent = panel.dataset.state || String(panelIndex + 1);
      button.addEventListener("click", () => {
        stage = stages.findIndex(state => state.panelIndex === panelIndex);
        render();
      });
      picker.append(button);
    });
    slide.querySelector(".slide-states").before(picker);
  });

  function currentSlide() { return byKey.get(order[slideIndex]); }

  function updateSlide(slide, view) {
    slide.querySelectorAll(".slide-states > [data-state]").forEach((panel, index) => {
      panel.hidden = index !== view.panelIndex;
    });
    slide.querySelectorAll(".state-picker > button").forEach((button, index) => {
      button.setAttribute("aria-current", index === view.panelIndex ? "step" : "false");
    });
    slide.querySelectorAll("[data-reveal]").forEach(element => {
      element.classList.toggle("revealed", Number(element.dataset.reveal) <= view.step);
    });
  }

  function render() {
    const slide = currentSlide();
    const {panels, stages} = presentations.get(slide);
    const view = stages[stage];
    slides.forEach(item => { item.hidden = item !== slide; });
    updateSlide(slide, view);
    const stateNumber = panels.length > 1 ? " [" + (view.panelIndex + 1) + "/" + panels.length + "]" : "";
    byId("position").textContent = String(slideIndex + 1).padStart(2, "0") + " / " + order.length + stateNumber;
    byId("previous").disabled = slideIndex === 0 && stage === 0;
    byId("next").disabled = slideIndex === order.length - 1 && stage === stages.length - 1;
    notes.replaceChildren();
    const heading = document.createElement("strong");
    const note = document.createElement("p");
    heading.textContent = "발표자 메모";
    note.textContent = slide.querySelector("template[data-notes]")?.content.textContent.trim() || "등록된 메모 없음";
    notes.append(heading, note);
    document.dispatchEvent(new CustomEvent("presentation:change", {
      detail: {slide, index: slideIndex, panel: view.panelIndex, step: view.step}
    }));
  }

  function goTo(index, lastStage = false) {
    slideIndex = index;
    stage = lastStage ? presentations.get(currentSlide()).stages.length - 1 : 0;
    render();
  }
  function advance(direction) {
    const stageCount = presentations.get(currentSlide()).stages.length;
    const target = stage + direction;
    if (target >= 0 && target < stageCount) {
      stage = target;
      render();
    } else if (order[slideIndex + direction]) {
      goTo(slideIndex + direction, direction < 0);
    }
  }

  function fit() {
    const {clientWidth, clientHeight} = byId("viewport");
    screen.style.setProperty("--zoom", Math.min(clientWidth / 1280, clientHeight / 720));
  }
  function setTheme(theme) {
    root.dataset.theme = theme;
    byId("theme").textContent = theme === "dark" ? "Mode B" : "Mode A";
    writeSetting("theme", theme);
  }
  function toggleTheme() { setTheme(root.dataset.theme === "dark" ? "light" : "dark"); }
  function toggleMatte() {
    const options = ["", "black", "white"];
    root.dataset.matte = options[(options.indexOf(root.dataset.matte) + 1) % options.length];
    writeSetting("matte", root.dataset.matte);
  }
  async function toggleFullscreen() {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await root.requestFullscreen();
  }

  function setOrder(nextOrder) {
    const activeKey = order[slideIndex];
    order = nextOrder;
    slideIndex = order.indexOf(activeKey);
    writeSetting("order", order);
    render();
    renderOverview();
  }
  function move(key, direction) {
    const nextOrder = [...order];
    const from = nextOrder.indexOf(key);
    const to = from + direction;
    if (to < 0 || to >= nextOrder.length) return;
    [nextOrder[from], nextOrder[to]] = [nextOrder[to], nextOrder[from]];
    setOrder(nextOrder);
    byId("overview-list").children[to]?.firstElementChild.focus();
  }
  function renderOverview() {
    const list = byId("overview-list");
    list.replaceChildren(...order.map((key, index) => {
      const row = document.createElement("li");
      const jump = document.createElement("button");
      jump.textContent = String(index + 1).padStart(2, "0") + "  " + title(byKey.get(key)).replace(/\s+/g, " ");
      if (index === slideIndex) jump.setAttribute("aria-current", "step");
      jump.addEventListener("click", () => {
        overview.close();
        goTo(index);
      });
      row.append(jump);
      for (const [direction, glyph, label] of [[-1, "↑", "앞으로 이동"], [1, "↓", "뒤로 이동"]]) {
        const button = document.createElement("button");
        button.textContent = glyph;
        button.setAttribute("aria-label", title(byKey.get(key)) + " " + label);
        button.disabled = !order[index + direction];
        button.addEventListener("click", () => move(key, direction));
        row.append(button);
      }
      return row;
    }));
  }
  function openOverview() {
    renderOverview();
    overview.showModal();
    byId("overview-list").children[slideIndex]?.firstElementChild.focus();
  }
  function toggleNotes() {
    notes.hidden = !notes.hidden;
    byId("notes-toggle").setAttribute("aria-pressed", String(!notes.hidden));
  }
  function renderTimer() {
    const seconds = Math.floor((elapsed + (startedAt === null ? 0 : Date.now() - startedAt)) / 1000);
    byId("timer").textContent = [Math.floor(seconds / 60), seconds % 60]
      .map(value => String(value).padStart(2, "0")).join(":");
    byId("timer").setAttribute("aria-pressed", String(startedAt !== null));
  }
  function toggleTimer() {
    const now = Date.now();
    if (startedAt !== null) {
      elapsed += now - startedAt;
      startedAt = null;
    } else {
      startedAt = now;
    }
    renderTimer();
  }

  function preparePrint() {
    const pages = order.flatMap(key => {
      const slide = byKey.get(key);
      const {panels} = presentations.get(slide);
      return (panels.length ? panels : [null]).map((panel, panelIndex) => {
        const page = slide.cloneNode(true);
        page.hidden = false;
        page.removeAttribute("id");
        page.querySelectorAll("[data-print-hide], template[data-notes]").forEach(element => element.remove());
        page.querySelectorAll("[data-print-only]").forEach(element => { element.hidden = false; });
        updateSlide(page, {panelIndex, step: Infinity});
        return page;
      });
    });
    printSlides.replaceChildren(...pages);
  }

  byId("previous").addEventListener("click", () => advance(-1));
  byId("next").addEventListener("click", () => advance(1));
  byId("overview-open").addEventListener("click", openOverview);
  byId("overview-close").addEventListener("click", () => overview.close());
  byId("reset-order").addEventListener("click", () => setOrder([...defaultOrder]));
  byId("theme").addEventListener("click", toggleTheme);
  byId("fullscreen").addEventListener("click", () => toggleFullscreen().catch(console.error));
  byId("notes-toggle").addEventListener("click", toggleNotes);
  byId("timer").addEventListener("click", toggleTimer);
  byId("timer-reset").addEventListener("click", () => {
    elapsed = 0;
    startedAt = null;
    renderTimer();
  });
  byId("print").addEventListener("click", () => window.print());
  byId("figure-close").addEventListener("click", () => figureView.close());
  byId("slides").addEventListener("click", event => {
    const zoom = event.target.closest("[data-zoom]");
    const image = zoom?.querySelector("img");
    if (image?.src) {
      figureImage.src = image.currentSrc || image.src;
      figureImage.alt = image.alt;
      figureView.showModal();
      return;
    }
    if (event.target.closest("a, button, input, select, textarea, label, summary, video, audio, canvas, [data-interactive], [contenteditable]")) return;
    if (!document.getSelection()?.toString()) advance(1);
  });

  document.addEventListener("keydown", event => {
    if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey ||
        overview.open || figureView.open ||
        event.target.closest?.("a, input, select, textarea, video, audio, canvas, [contenteditable], [data-interactive]") ||
        (event.key === " " && event.target.closest?.("button"))) return;
    const actions = {
      ArrowLeft: () => advance(-1), PageUp: () => advance(-1),
      ArrowRight: () => advance(1), PageDown: () => advance(1), " ": () => advance(event.shiftKey ? -1 : 1),
      Home: () => goTo(0), End: () => goTo(order.length - 1),
      o: openOverview, t: toggleTheme, n: toggleNotes, m: toggleMatte,
      h: () => { byId("toolbar").hidden = !byId("toolbar").hidden; },
      f: () => toggleFullscreen().catch(console.error)
    };
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const handler = Object.hasOwn(actions, key) ? actions[key] : null;
    if (handler) {
      event.preventDefault();
      handler();
    }
  });
  window.addEventListener("resize", fit);
  window.addEventListener("beforeprint", preparePrint);
  window.addEventListener("afterprint", () => printSlides.replaceChildren());
  setInterval(renderTimer, 500);
  fit();
  setTheme(root.dataset.theme);
  render();
})();
