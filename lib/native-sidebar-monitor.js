(() => {
  const PALETTE_DEFS = {
    gemini:['#4285F4','#9B72CB','#EB4335','#FA8C33','#FABC05','#34A853'],
    aurora:['#29E09E','#26BDFA','#7561FA','#DB70FA'],
    colorful:['#33D170','#2E94F2','#AD57F2','#FA57A3','#FA9E38'],
    neon:['#00D6FA','#4766FF','#D133FA','#FA3394'],
    accent:['var(--primary,#4285F4)','color-mix(in srgb,var(--primary,#4285F4) 72%,white)','var(--primary,#4285F4)'],
    quota:['#0D9488','#10B981','#34D399','#34D399','#10B981','#0D9488']
  };

  const QUOTA_TONE_DEFS = {
    ok:['#0D9488','#10B981','#34D399','#34D399','#10B981','#0D9488'],
    warning:['#D97706','#F59E0B','#FBBF24','#FBBF24','#F59E0B','#D97706'],
    critical:['#DC2626','#EF4444','#F87171','#F87171','#EF4444','#DC2626']
  };

  function expandPaletteStops(colors) {
    const list = Array.isArray(colors) && colors.length ? colors : PALETTE_DEFS.gemini;
    if (list.length === 1) return Array.from({ length: 6 }, () => list[0]);
    return Array.from({ length: 6 }, (_, i) => {
      const pos = (i * (list.length - 1)) / 5;
      const lo = Math.floor(pos);
      const hi = Math.min(list.length - 1, lo + 1);
      const frac = pos - lo;
      if (lo === hi || frac < 0.001) return list[lo];
      if (frac > 0.999) return list[hi];
      const hiPct = Math.round(frac * 100);
      return `color-mix(in srgb,${list[lo]} ${100 - hiPct}%,${list[hi]} ${hiPct}%)`;
    });
  }

  function formatStopVars(colors) {
    return expandPaletteStops(colors).map((c, i) => `--agy-stop-${i}:${c}`).join(';');
  }

  const BEAM_STYLES = ['sweep', 'pulse-inner', 'pulse-outside'];

  function resolveEffectiveStyle(opts = {}) {
    const choice = opts?.sidebarRunningBeamStyle || 'sweep';
    return BEAM_STYLES.includes(choice) ? choice : 'sweep';
  }

  function resolveEffectivePalette(opts = {}) {
    const choice = opts?.sidebarRunningBeamPalette || 'sync';
    if (choice === 'sync') {
      const synced = opts?.composerWorkingBeamPalette || 'gemini';
      return PALETTE_DEFS[synced] ? synced : 'gemini';
    }
    return PALETTE_DEFS[choice] ? choice : 'gemini';
  }

  function buildStylesheet() {
    const paletteRules = Object.entries(PALETTE_DEFS).map(([key, colors]) =>
      `html[data-agy-sb-palette="${key}"] [data-agy-sb-running="true"]{${formatStopVars(colors)}}`
    ).join('\n');
    const quotaToneRules = Object.entries(QUOTA_TONE_DEFS).map(([tone, colors]) =>
      `html[data-agy-sb-palette="quota"][data-agy-sb-quota-tone="${tone}"] [data-agy-sb-running="true"]{${formatStopVars(colors)}}`
    ).join('\n');
    return `
      ${paletteRules}
      ${quotaToneRules}
      @keyframes agy-sb-sweep{
        0%{transform:translate3d(-56%,0,0);opacity:0}
        10%{opacity:1}
        90%{opacity:1}
        100%{transform:translate3d(104%,0,0);opacity:0}
      }
      [data-agy-sb-running="true"]{position:relative;isolation:isolate;border-radius:8px}
      html[data-agy-sb-palette] [data-agy-sb-running="true"][data-agy-sb-state="waiting"],
      [data-agy-sb-state="waiting"]{--agy-stop-0:#D97706;--agy-stop-1:#F59E0B;--agy-stop-2:#FCD34D;--agy-stop-3:#FCD34D;--agy-stop-4:#F59E0B;--agy-stop-5:#D97706}
      .agy-sb-beam-layer{position:absolute;inset:0;border-radius:inherit;pointer-events:none;overflow:hidden;contain:layout style paint;z-index:20}
      .agy-sb-beam-glow{position:absolute;inset:0;border-radius:inherit;overflow:hidden;contain:layout style paint;pointer-events:none}
      .agy-sb-beam-border{
        position:absolute;inset:0;border-radius:inherit;padding:1px;pointer-events:none;overflow:hidden;contain:layout style paint;
        background:transparent;
        -webkit-mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);
        -webkit-mask-composite:xor;
        mask-composite:exclude;
      }
      .agy-sb-fade{
        position:absolute;inset:0;pointer-events:none;
        -webkit-mask-image:linear-gradient(90deg,transparent 0%,rgba(0,0,0,.42) 5%,#000 13%,#000 87%,rgba(0,0,0,.42) 95%,transparent 100%);
        mask-image:linear-gradient(90deg,transparent 0%,rgba(0,0,0,.42) 5%,#000 13%,#000 87%,rgba(0,0,0,.42) 95%,transparent 100%);
      }
      .agy-sb-slide{
        position:absolute;inset:0;pointer-events:none;
        transform:translate3d(22%,0,0);
        opacity:.88;
        will-change:transform,opacity;
      }
      .agy-sb-plume,.agy-sb-edge{
        position:absolute;left:0;
        background:linear-gradient(90deg,transparent 0%,var(--agy-stop-0) 12%,var(--agy-stop-1) 28%,var(--agy-stop-2) 44%,var(--agy-stop-3) 60%,var(--agy-stop-4) 76%,var(--agy-stop-5) 88%,transparent 100%);
      }
      .agy-sb-plume{bottom:-9px;width:52%;min-width:96px;max-width:152px;height:18px;filter:blur(9px);opacity:.32}
      .agy-sb-edge{bottom:-1.5px;width:56%;min-width:104px;max-width:160px;height:4px;filter:blur(.45px);opacity:.92}
      .dark .agy-sb-plume{opacity:.48}
      .dark .agy-sb-edge{opacity:.98}
      [data-agy-sb-running="true"][data-agy-sb-state="external"] .agy-sb-plume{opacity:.22}
      [data-agy-sb-running="true"][data-agy-sb-state="external"] .agy-sb-edge{opacity:.72}
      .dark [data-agy-sb-running="true"][data-agy-sb-state="external"] .agy-sb-plume{opacity:.32}
      .dark [data-agy-sb-running="true"][data-agy-sb-state="external"] .agy-sb-edge{opacity:.82}
      .pt-run-group .agy-sb-plume{opacity:.29}
      .dark .pt-run-group .agy-sb-plume{opacity:.44}
      .agy-sb-p1,.agy-sb-p2,.agy-sb-p3{display:none}
      .agy-sb-slide{animation:agy-sb-sweep calc(2.8s / var(--agy-sb-beam-speed,1)) linear infinite}
      @keyframes agy-sb-hue{
        0%{filter:hue-rotate(0deg)}
        100%{filter:hue-rotate(360deg)}
      }
      @keyframes agy-sb-p1{
        0%{transform:translate3d(-36%,-44%,0) scale(.78,.86);opacity:.08}
        24%{transform:translate3d(-8%,-46%,0) scale(1.2,1.1);opacity:.94}
        52%{transform:translate3d(26%,-40%,0) scale(.96,.94);opacity:.44}
        74%{transform:translate3d(12%,42%,0) scale(.76,.85);opacity:.06}
        100%{transform:translate3d(-36%,-44%,0) scale(.78,.86);opacity:.08}
      }
      @keyframes agy-sb-p2{
        0%{transform:translate3d(38%,44%,0) scale(.76,.86);opacity:.07}
        28%{transform:translate3d(12%,46%,0) scale(1.22,1.12);opacity:.96}
        58%{transform:translate3d(-28%,42%,0) scale(1.02,.96);opacity:.48}
        80%{transform:translate3d(-12%,-42%,0) scale(.75,.85);opacity:.06}
        100%{transform:translate3d(38%,44%,0) scale(.76,.86);opacity:.07}
      }
      @keyframes agy-sb-p3{
        0%{transform:translate3d(44%,-26%,0) scale(.78,.88);opacity:.06}
        22%{transform:translate3d(32%,-44%,0) scale(1.16,1.08);opacity:.92}
        46%{transform:translate3d(42%,32%,0) scale(.88,.94);opacity:.22}
        68%{transform:translate3d(-34%,44%,0) scale(1.18,1.1);opacity:.88}
        88%{transform:translate3d(-44%,-22%,0) scale(.8,.86);opacity:.12}
        100%{transform:translate3d(44%,-26%,0) scale(.78,.88);opacity:.06}
      }
      /* Shared razor-thin 1px 3-spotlight living pulse base */
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-slide,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-slide{
        transform:none;
        opacity:1;
        animation:none;
        will-change:filter;
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-beam-border,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-beam-border{
        padding:1px;
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-beam-border .agy-sb-fade,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-beam-border .agy-sb-fade{
        -webkit-mask-image:none;
        mask-image:none;
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-edge,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-edge{
        inset:0;
        width:auto;
        min-width:0;
        max-width:none;
        height:auto;
        background:none;
        filter:saturate(1.4) brightness(.9);
        opacity:.96;
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-p1,
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-p2,
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-p3,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-p1,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-p2,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-p3{
        display:block;
        position:absolute;
        inset:0;
        pointer-events:none;
        background:var(--agy-spot-bg);
        will-change:transform,opacity;
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-p1,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-p1{
        --agy-spot-bg:radial-gradient(ellipse 32% 64% at 50% 50%,var(--agy-stop-0) 0%,color-mix(in srgb,var(--agy-stop-1) 46%,transparent) 42%,transparent 74%);
        transform:translate3d(-24%,-44%,0) scale(1.06,1.04);
        opacity:.82;
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-p2,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-p2{
        --agy-spot-bg:radial-gradient(ellipse 34% 64% at 50% 50%,var(--agy-stop-2) 0%,color-mix(in srgb,var(--agy-stop-3) 46%,transparent) 42%,transparent 74%);
        transform:translate3d(26%,44%,0) scale(1.08,1.04);
        opacity:.78;
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-p3,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-p3{
        --agy-spot-bg:radial-gradient(ellipse 30% 66% at 50% 50%,var(--agy-stop-4) 0%,color-mix(in srgb,var(--agy-stop-5) 46%,transparent) 42%,transparent 74%);
        transform:translate3d(38%,-36%,0) scale(.9,.92);
        opacity:.24;
      }
      /* Pulse Inner: strictly clipped razor-thin 1px living rim + delicate localized inward bleed */
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-beam-glow .agy-sb-fade{
        -webkit-mask-image:
          linear-gradient(to bottom,#fff 0%,transparent 10px,transparent calc(100% - 10px),#fff 100%),
          linear-gradient(to right,#fff 0%,transparent 16px,transparent calc(100% - 16px),#fff 100%);
        -webkit-mask-composite:source-over;
        mask-image:
          linear-gradient(to bottom,#fff 0%,transparent 10px,transparent calc(100% - 10px),#fff 100%),
          linear-gradient(to right,#fff 0%,transparent 16px,transparent calc(100% - 16px),#fff 100%);
        mask-composite:add;
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-plume{
        inset:0;
        width:auto;
        min-width:0;
        max-width:none;
        height:auto;
        background:none;
        filter:saturate(1.3);
        opacity:.34;
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p1{
        --agy-spot-bg:radial-gradient(ellipse 46% 86% at 50% 50%,var(--agy-stop-0) 0%,color-mix(in srgb,var(--agy-stop-1) 48%,transparent) 48%,transparent 86%);
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p2{
        --agy-spot-bg:radial-gradient(ellipse 48% 86% at 50% 50%,var(--agy-stop-2) 0%,color-mix(in srgb,var(--agy-stop-3) 48%,transparent) 48%,transparent 86%);
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p3{
        --agy-spot-bg:radial-gradient(ellipse 44% 88% at 50% 50%,var(--agy-stop-4) 0%,color-mix(in srgb,var(--agy-stop-5) 48%,transparent) 48%,transparent 86%);
      }
      html[data-agy-sb-style="pulse-inner"] .pt-run-group [data-agy-sb-running="true"] .agy-sb-plume{
        opacity:.3;
      }
      html.dark[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-plume,
      html[data-agy-sb-style="pulse-inner"] .dark [data-agy-sb-running="true"] .agy-sb-plume{
        filter:saturate(1.2);
        opacity:.42;
      }
      html.dark[data-agy-sb-style="pulse-inner"] .pt-run-group [data-agy-sb-running="true"] .agy-sb-plume,
      html[data-agy-sb-style="pulse-inner"] .dark .pt-run-group [data-agy-sb-running="true"] .agy-sb-plume{
        opacity:.38;
      }
      html.dark[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-edge,
      html[data-agy-sb-style="pulse-inner"] .dark [data-agy-sb-running="true"] .agy-sb-edge{
        filter:saturate(1.25) brightness(1.12);
        opacity:.98;
      }
      /* Pulse Outside: clean row interior + ethereal localized outer misty clouds + razor-thin 1px specular rim */
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"]{
        overflow:visible!important;
      }
      html[data-agy-sb-style="pulse-outside"] .pt-run-list{
        padding:4px 4px;
        gap:4px;
      }
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-beam-layer{
        overflow:visible;
        contain:layout style;
        z-index:auto;
      }
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-beam-border{
        z-index:20;
      }
      html.dark[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-edge,
      html[data-agy-sb-style="pulse-outside"] .dark [data-agy-sb-running="true"] .agy-sb-edge{
        filter:saturate(1.25) brightness(1.12);
        opacity:.98;
      }
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-beam-glow{
        inset:-4px -3px;
        padding:4px 3px;
        border-radius:11px / 12px;
        overflow:visible;
        contain:layout style;
        z-index:-1;
        -webkit-mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);
        -webkit-mask-composite:xor;
        mask:linear-gradient(#fff 0 0) content-box,linear-gradient(#fff 0 0);
        mask-composite:exclude;
      }
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-beam-glow .agy-sb-fade{
        -webkit-mask-image:
          linear-gradient(to bottom,transparent 0%,#000 3.5px,#000 calc(100% - 3.5px),transparent 100%),
          linear-gradient(to right,transparent 0%,#000 2.5px,#000 calc(100% - 2.5px),transparent 100%);
        -webkit-mask-composite:source-in;
        mask-image:
          linear-gradient(to bottom,transparent 0%,#000 3.5px,#000 calc(100% - 3.5px),transparent 100%),
          linear-gradient(to right,transparent 0%,#000 2.5px,#000 calc(100% - 2.5px),transparent 100%);
        mask-composite:intersect;
      }
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume,
      html[data-agy-sb-style="pulse-outside"] .pt-run-group [data-agy-sb-running="true"] .agy-sb-plume{
        inset:4px 3px;
        width:auto;
        min-width:0;
        max-width:none;
        height:auto;
        background:none;
        overflow:visible;
        filter:none;
        opacity:.46;
      }
      html.dark[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume,
      html[data-agy-sb-style="pulse-outside"] .dark [data-agy-sb-running="true"] .agy-sb-plume,
      html.dark[data-agy-sb-style="pulse-outside"] .pt-run-group [data-agy-sb-running="true"] .agy-sb-plume,
      html[data-agy-sb-style="pulse-outside"] .dark .pt-run-group [data-agy-sb-running="true"] .agy-sb-plume{
        opacity:.54;
      }
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p1,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p2,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p3{
        background:none;
        overflow:visible;
      }
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p1::before,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p2::before,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p3::before,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p1::after,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p2::after,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p3::after{
        content:'';
        position:absolute;
        pointer-events:none;
        background:var(--agy-spot-bg);
      }
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p1::before,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p2::before,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p3::before{
        inset:-1px;
        filter:blur(4px) saturate(1.32) brightness(.94);
        opacity:.86;
      }
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p1::after,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p2::after,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p3::after{
        inset:-2px;
        filter:blur(6px) saturate(1.32) brightness(.94);
        opacity:.54;
      }
      html.dark[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p1::before,
      html.dark[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p2::before,
      html.dark[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p3::before,
      html[data-agy-sb-style="pulse-outside"] .dark [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p1::before,
      html[data-agy-sb-style="pulse-outside"] .dark [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p2::before,
      html[data-agy-sb-style="pulse-outside"] .dark [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p3::before{
        filter:blur(4px) saturate(1.2);
      }
      html.dark[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p1::after,
      html.dark[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p2::after,
      html.dark[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p3::after,
      html[data-agy-sb-style="pulse-outside"] .dark [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p1::after,
      html[data-agy-sb-style="pulse-outside"] .dark [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p2::after,
      html[data-agy-sb-style="pulse-outside"] .dark [data-agy-sb-running="true"] .agy-sb-plume .agy-sb-p3::after{
        filter:blur(6px) saturate(1.2);
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-slide,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-slide{
        animation:agy-sb-hue calc(10s / var(--agy-sb-beam-speed,1)) linear infinite;
      }
      html[data-agy-sb-style="pulse-inner"][data-agy-sb-palette="accent"] [data-agy-sb-running="true"] .agy-sb-slide,
      html[data-agy-sb-style="pulse-outside"][data-agy-sb-palette="accent"] [data-agy-sb-running="true"] .agy-sb-slide,
      html[data-agy-sb-style="pulse-inner"][data-agy-sb-palette="quota"] [data-agy-sb-running="true"] .agy-sb-slide,
      html[data-agy-sb-style="pulse-outside"][data-agy-sb-palette="quota"] [data-agy-sb-running="true"] .agy-sb-slide,
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"][data-agy-sb-state="waiting"] .agy-sb-slide,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"][data-agy-sb-state="waiting"] .agy-sb-slide{
        animation:none;
        filter:none;
        will-change:auto;
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-p1,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-p1{
        animation:agy-sb-p1 calc(4.1s / var(--agy-sb-beam-speed,1)) ease-in-out infinite;
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-p2,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-p2{
        animation:agy-sb-p2 calc(5.7s / var(--agy-sb-beam-speed,1)) ease-in-out calc(-1.9s / var(--agy-sb-beam-speed,1)) infinite;
      }
      html[data-agy-sb-style="pulse-inner"] [data-agy-sb-running="true"] .agy-sb-p3,
      html[data-agy-sb-style="pulse-outside"] [data-agy-sb-running="true"] .agy-sb-p3{
        animation:agy-sb-p3 calc(7.3s / var(--agy-sb-beam-speed,1)) ease-in-out calc(-3.8s / var(--agy-sb-beam-speed,1)) infinite;
      }
      html[data-agy-sb-hide-spinner="true"] .agy-sidebar-row[data-agy-sb-running="true"] [data-agy-sb-native-spinner="true"],
      html[data-agy-sb-hide-spinner="true"] [data-agy-sb-subtask-active="true"] [data-agy-sb-native-spinner="true"],
      html[data-agy-sb-hide-spinner="true"] .pt-run-item[data-agy-sb-running="true"] .pt-run-spinner{
        display:none!important;
      }
      [data-agy-powertools-root="sidebar-running-group"]:empty{display:none}
      [data-agy-powertools-root="sidebar-running-group"][data-agy-sidebar-section-slot="true"]{
        padding-inline:var(--pt-run-slot-pad-x,8px);
        box-sizing:border-box;
      }
      .pt-run-group{
        display:flex;
        flex-direction:column;
        gap:2px;
        margin:8px 0 0;
        margin-inline-start:var(--pt-run-group-offset-start,0px);
        margin-inline-end:var(--pt-run-group-offset-end,0px);
        padding:0;
        width:auto;
        min-width:0;
      }
      [data-agy-sidebar-section-slot="true"] .pt-run-group{
        margin-top:0;
      }
      .pt-run-head{
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:4px;
        padding:0;
        height:24px;
        min-height:24px;
      }
      .pt-run-toggle{
        display:inline-flex;
        align-items:center;
        gap:6px;
        min-width:0;
        flex:1;
        height:24px;
        min-height:24px;
        padding:4px var(--pt-run-head-pad-end,var(--pt-run-pad-x,8px)) 4px var(--pt-run-head-pad-start,var(--pt-run-pad-x,8px));
        box-sizing:border-box;
        border:0;
        border-radius:8px;
        background:transparent;
        color:var(--pt-run-head-color,var(--muted-foreground));
        font:inherit;
        font-size:var(--pt-run-head-size,12px);
        font-weight:var(--pt-run-head-weight,var(--agy-fw-semibold,600));
        line-height:var(--pt-run-head-lh,1.35);
        letter-spacing:0;
        cursor:pointer;
        text-align:left;
        transition:color 140ms ease,background-color 140ms ease;
      }
      .pt-run-toggle:hover{color:var(--foreground);background:color-mix(in srgb,var(--sidebar-muted,var(--secondary)) 55%,transparent)}
      .pt-run-toggle:hover .pt-run-count{color:var(--foreground)}
      .pt-run-toggle:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}
      .pt-run-chev{
        flex:none;
        opacity:1;
        transition:transform 150ms ease,opacity 140ms ease;
      }
      .pt-run-toggle[aria-expanded="true"] .pt-run-chev{transform:rotate(90deg)}
      .pt-run-count{
        margin-inline-start:auto;
        display:inline-flex;
        align-items:center;
        justify-content:center;
        padding:0;
        color:var(--pt-run-head-color,var(--muted-foreground));
        opacity:1;
        font-size:11px;
        line-height:1;
        font-variant-numeric:tabular-nums;
        font-weight:var(--agy-fw-normal,400);
        transition:color 140ms ease;
      }
      [data-agy-sidebar-section-slot="true"] .pt-run-count{
        min-width:20px;
      }
      .pt-run-list{
        display:flex;
        flex-direction:column;
        gap:1px;
        max-height:212px;
        overflow-y:auto;
        overflow-x:hidden;
        padding:1px 0 2px;
        scrollbar-width:thin;
      }
      .pt-run-item{
        display:flex;
        flex-direction:column;
        gap:1px;
        width:100%;
        min-width:0;
        padding:5px var(--pt-run-pad-x,8px);
        border-radius:8px;
        text-decoration:none;
        color:var(--pt-run-title-color,var(--secondary-foreground,var(--foreground)));
        background:transparent;
        cursor:pointer;
        box-sizing:border-box;
        transition:background-color 140ms ease,color 140ms ease;
      }
      .pt-run-item:hover{
        color:var(--foreground);
        background:var(--sidebar-muted,var(--secondary));
      }
      .pt-run-group[data-compact="true"]{
        --pt-run-compact-trailing:var(--pt-run-compact-pad-end,var(--pt-run-pad-x,8px));
        margin-block-end:0;
        padding-block-end:0;
      }
      .pt-run-group[data-compact="true"] .pt-run-list{
        gap:2px;
        padding-block-end:0;
      }
      .pt-run-group[data-compact="true"] .pt-run-item{
        min-block-size:var(--pt-run-row-height,28px);
        padding-block:var(--pt-run-compact-pad-top,4px) var(--pt-run-compact-pad-bottom,4px);
        padding-inline:var(--pt-run-compact-pad-start,var(--pt-run-pad-x,8px)) var(--pt-run-compact-trailing);
        border-radius:var(--pt-run-row-radius,8px);
        justify-content:center;
      }
      .pt-run-item:focus-visible{
        outline:2px solid var(--primary);
        outline-offset:-2px;
      }
      .pt-run-item[aria-current="page"]{
        color:var(--foreground);
        background:color-mix(in srgb,var(--sidebar-muted,var(--secondary)) 92%,transparent);
      }
      .pt-run-item:hover .pt-run-title,
      .pt-run-item[aria-current="page"] .pt-run-title{
        color:var(--foreground);
      }
      .pt-run-item[aria-current="page"] .pt-run-title{
        font-weight:var(--agy-fw-medium,500);
      }
      .pt-run-item[data-status="read"]:not([aria-current="page"]){
        opacity:.56;
      }
      .pt-run-item[data-status="read"]:not([aria-current="page"]):hover{
        opacity:.88;
      }
      .pt-run-row{position:relative;min-width:0}
      .pt-run-row .pt-run-item{padding-inline-end:30px}
      .pt-run-clear-read,.pt-run-dismiss{
        border:0;
        border-radius:6px;
        background:transparent;
        color:var(--muted-foreground);
        font:inherit;
        font-size:11px;
        cursor:pointer;
      }
      .pt-run-clear-read{padding:3px 5px;flex:0 1 auto;min-width:0;max-width:50%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .pt-run-dismiss{position:absolute;inset-block-start:4px;inset-inline-end:4px;width:22px;height:22px;font-size:16px;opacity:0}
      .pt-run-group[data-compact="true"] .pt-run-row > .pt-run-item{
        padding-inline-end:calc(var(--pt-run-compact-trailing) + 28px);
      }
      .pt-run-group[data-compact="true"] .pt-run-row > .pt-run-dismiss{
        inset-block:0;
        inset-inline-end:var(--pt-run-compact-trailing);
        margin-block:auto;
        display:grid;
        place-items:center;
        padding:0;
        line-height:1;
      }
      .pt-run-row:hover .pt-run-dismiss,.pt-run-row:focus-within .pt-run-dismiss,
      .pt-run-side-row:hover .pt-run-dismiss,.pt-run-side-row:focus-within .pt-run-dismiss{opacity:1}
      @media (hover:none){.pt-run-dismiss{opacity:1}}
      .pt-run-clear-read:hover,.pt-run-dismiss:hover{color:var(--foreground);background:var(--sidebar-muted,var(--secondary))}
      .pt-run-clear-read:focus-visible,.pt-run-dismiss:focus-visible,.pt-run-side-question:focus-visible{outline:2px solid var(--primary);outline-offset:-2px}
      .pt-run-side-row{
        display:flex;
        align-items:center;
        gap:2px;
        min-width:0;
        margin-inline-start:16px;
      }
      .pt-run-side-question{
        display:flex;
        align-items:center;
        gap:6px;
        min-width:0;
        margin-inline-start:16px;
        padding:3px 8px;
        border-radius:6px;
        font-size:11px;
        color:var(--muted-foreground);
        text-decoration:none;
        transition:background-color 140ms ease,color 140ms ease,opacity 140ms ease;
      }
      .pt-run-side-row .pt-run-side-question{
        flex:1;
        margin-inline-start:0;
      }
      .pt-run-side-question:hover{color:var(--foreground);background:var(--sidebar-muted,var(--secondary))}
      .pt-run-side-question[data-status="read"]{opacity:.56}
      .pt-run-side-row:hover .pt-run-side-question[data-status="read"],
      .pt-run-side-row:focus-within .pt-run-side-question[data-status="read"],
      .pt-run-side-question[data-status="read"]:hover{opacity:1}
      .pt-run-side-dismiss{
        position:static;
        flex:none;
        display:inline-flex;
        align-items:center;
        justify-content:center;
        width:20px;
        height:20px;
        padding:0;
        font-size:14px;
        line-height:1;
      }
      .pt-run-side-question .pt-run-title{font-size:inherit}
      .pt-run-top{
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:6px;
        min-width:0;
      }
      .pt-run-title{
        flex:1;
        min-width:0;
        overflow:hidden;
        text-overflow:ellipsis;
        white-space:nowrap;
        font-size:var(--pt-run-title-size,13px);
        font-weight:var(--pt-run-title-weight,var(--agy-fw-normal,400));
        line-height:var(--pt-run-title-lh,1.3);
        color:var(--pt-run-title-color,var(--secondary-foreground,var(--foreground)));
      }
      .pt-run-badge{
        flex:none;
        display:inline-flex;
        align-items:center;
        height:16px;
        padding:0 6px;
        border-radius:9999px;
        font-size:11px;
        line-height:1;
        font-weight:var(--agy-fw-medium,500);
        white-space:nowrap;
        background:color-mix(in srgb,var(--foreground) 7%,transparent);
        color:var(--secondary-foreground);
      }
      .pt-run-badge[data-tone="subagent"],.pt-run-badge[data-tone="preview"],.pt-run-badge[data-tone="external"]{
        background:color-mix(in srgb,var(--primary) 14%,transparent);
        color:var(--primary);
      }
      @keyframes agy-sb-ext-pulse{
        0%,100%{opacity:.55;transform:scale(.94)}
        50%{opacity:1;transform:scale(1.04)}
      }
      .agy-sb-ext-badge{
        flex:none;
        display:inline-flex;
        align-items:center;
        justify-content:center;
        gap:3px;
        height:16px;
        min-width:16px;
        padding:0 5px;
        margin-inline-start:4px;
        border-radius:9999px;
        font-size:10.5px;
        line-height:1;
        font-weight:var(--agy-fw-medium,500);
        font-variant-numeric:tabular-nums;
        white-space:nowrap;
        background:color-mix(in srgb,var(--primary) 13%,transparent);
        color:var(--primary);
      }
      .agy-sb-ext-badge[data-tone="waiting"]{
        background:color-mix(in srgb,#F59E0B 16%,transparent);
        color:#925D06;
      }
      .dark .agy-sb-ext-badge[data-tone="waiting"]{
        background:color-mix(in srgb,#FBBF24 18%,transparent);
        color:#FBBF24;
      }
      .agy-sb-ext-icon{
        flex:none;
        width:10px;
        height:10px;
        display:block;
      }
      @media (prefers-reduced-motion: no-preference){
        .agy-sb-ext-icon{animation:agy-sb-ext-pulse 2s ease-in-out infinite}
      }
      .pt-run-badge[data-tone="waiting"]{
        background:color-mix(in srgb,#F59E0B 16%,transparent);
        color:#925D06;
      }
      .dark .pt-run-badge[data-tone="waiting"]{
        background:color-mix(in srgb,#FBBF24 18%,transparent);
        color:#FBBF24;
      }
      .pt-run-status-wrap{
        flex:none;
        display:inline-flex;
        align-items:center;
        gap:6px;
      }
      .pt-run-unread-dot{
        flex:none;
        display:inline-flex;
        align-items:center;
        justify-content:center;
        width:12px;
        height:12px;
      }
      .pt-run-unread-dot::after{
        content:'';
        width:7px;
        height:7px;
        border-radius:9999px;
        background:var(--primary);
        box-shadow:0 0 0 3px color-mix(in srgb,var(--primary) 16%,transparent);
      }
      .pt-run-group[data-compact="true"] .pt-run-item .pt-run-unread-dot{inline-size:12px}
      @keyframes agy-run-dot-pulse{
        0%,24.99%{opacity:.95}
        25%,100%{opacity:.28}
      }
      .pt-run-spinner{
        flex:none;
        display:inline-grid;
        grid-template-columns:repeat(2,3px);
        grid-template-rows:repeat(2,3px);
        gap:2px;
        place-content:center;
        width:12px;
        height:12px;
        color:var(--muted-foreground);
      }
      .pt-run-spinner-dot{
        width:3px;
        height:3px;
        border-radius:9999px;
        background:currentColor;
        opacity:.28;
      }
      @media (prefers-reduced-motion: no-preference){
        .pt-run-spinner-dot{animation:agy-run-dot-pulse 1.2s steps(1,end) infinite}
        .pt-run-spinner-dot:nth-child(2){animation-delay:.3s}
        .pt-run-spinner-dot:nth-child(4){animation-delay:.6s}
        .pt-run-spinner-dot:nth-child(3){animation-delay:.9s}
      }
      .pt-run-meta{
        display:flex;
        align-items:center;
        gap:6px;
        min-width:0;
        font-size:12px;
        line-height:1.25;
        color:var(--muted-foreground);
      }
      .pt-run-proj{
        display:inline-flex;
        align-items:center;
        gap:3px;
        min-width:0;
        overflow:hidden;
        text-overflow:ellipsis;
        white-space:nowrap;
      }
      .pt-run-steps{margin-inline-start:auto;
        flex:none;
        font-variant-numeric:tabular-nums;
        opacity:.85;
      }
      .pt-run-resize{
        display:flex;
        align-items:center;
        justify-content:center;
        width:100%;
        height:6px;
        margin-top:1px;
        padding:0;
        border:0;
        background:transparent;
        cursor:row-resize;
        touch-action:none;
        user-select:none;
      }
      [data-agy-sidebar-section-slot="true"] .pt-run-resize{
        height:8px;
        margin-top:0;
        margin-bottom:-8px;
      }
      .pt-run-resize:focus-visible{outline:2px solid var(--primary);outline-offset:-2px;border-radius:4px}
      .pt-run-resize-bar{
        width:28px;
        height:2px;
        border-radius:9999px;
        background:color-mix(in srgb,var(--foreground) 16%,transparent);
        opacity:0;
        transition:opacity 140ms ease,width 140ms ease,height 140ms ease,background-color 140ms ease;
      }
      .pt-run-group:hover .pt-run-resize-bar,
      .pt-run-resize:hover .pt-run-resize-bar,
      .pt-run-resize:focus-visible .pt-run-resize-bar,
      .pt-run-resize[data-resizing="true"] .pt-run-resize-bar{
        opacity:1;
      }
      @media (hover:none){.pt-run-resize-bar{opacity:.7}}
      .pt-run-resize:hover .pt-run-resize-bar,
      .pt-run-resize:focus-visible .pt-run-resize-bar,
      .pt-run-resize[data-resizing="true"] .pt-run-resize-bar{
        width:44px;
        height:3px;
        background:color-mix(in srgb,var(--primary) 72%,transparent);
      }
      .pt-run-hover-card{
        position:fixed;
        top:0;
        left:0;
        z-index:9999;
        width:296px;
        max-width:min(320px,calc(100vw - 28px));
        padding:11px 13px;
        border-radius:10px;
        border:1px solid color-mix(in srgb,var(--border) 88%,transparent);
        background:var(--popover,var(--card,#18181b));
        color:var(--popover-foreground,var(--foreground));
        box-shadow:0 10px 28px rgba(0,0,0,.32),0 2px 8px rgba(0,0,0,.18);
        pointer-events:none;
        visibility:hidden;
        opacity:0;
        transform:translate3d(-4px,0,0);
        transition:opacity 120ms ease,transform 120ms ease;
        box-sizing:border-box;
      }
      .pt-run-hover-card[data-open="true"]{
        visibility:visible;
        opacity:1;
        transform:translate3d(0,0,0);
      }
      .pt-run-hc-title{
        font-size:13px;
        font-weight:var(--agy-fw-semibold,600);
        line-height:1.35;
        color:var(--foreground);
        display:-webkit-box;
        -webkit-line-clamp:2;
        -webkit-box-orient:vertical;
        overflow:hidden;
        word-break:break-word;
      }
      .pt-run-hc-meta{
        display:flex;
        flex-direction:column;
        gap:4px;
        margin-top:6px;
        font-size:11.5px;
        line-height:1.3;
        color:var(--muted-foreground);
      }
      .pt-run-hc-row{
        display:flex;
        align-items:center;
        gap:6px;
        min-width:0;
      }
      .pt-run-hc-row-icon{
        flex:none;
        display:inline-flex;
        align-items:center;
        justify-content:center;
        width:12px;
        height:12px;
        color:var(--muted-foreground);
      }
      .pt-run-hc-row-text{
        min-width:0;
        overflow:hidden;
        text-overflow:ellipsis;
        white-space:nowrap;
      }
      .pt-run-hc-status-dot{
        width:6px;
        height:6px;
        border-radius:9999px;
        flex:none;
        background:var(--primary);
      }
      .pt-run-hc-status-dot[data-tone="waiting"]{background:#F59E0B}
      .pt-run-hc-status-dot[data-tone="stopping"]{background:var(--muted-foreground)}
      .pt-run-hc-status-dot[data-tone="external"]{background:var(--primary)}
      .pt-run-hc-preview{
        margin-top:8px;
        padding-top:8px;
        border-top:1px solid color-mix(in srgb,var(--border) 68%,transparent);
      }
      .pt-run-hc-prompt{
        font-size:12px;
        font-weight:var(--agy-fw-medium,500);
        line-height:1.38;
        color:var(--foreground);
        display:-webkit-box;
        -webkit-line-clamp:2;
        -webkit-box-orient:vertical;
        overflow:hidden;
        word-break:break-word;
      }
      .pt-run-hc-reply{
        margin-top:4px;
        font-size:11.5px;
        line-height:1.42;
        color:var(--muted-foreground);
        display:-webkit-box;
        -webkit-line-clamp:3;
        -webkit-box-orient:vertical;
        overflow:hidden;
        word-break:break-word;
      }
      .pt-run-hc-foot{
        display:flex;
        align-items:center;
        justify-content:space-between;
        gap:8px;
        margin-top:6px;
        font-size:10.5px;
        line-height:1.2;
        color:color-mix(in srgb,var(--muted-foreground) 80%,transparent);
        font-variant-numeric:tabular-nums;
      }
      [data-agy-native-hc-suppressed="true"]{
        opacity:0!important;
        visibility:hidden!important;
        pointer-events:none!important;
      }
    `;
  }

  const TERMINAL_EXTERNAL_WORKER_STATUSES = new Set(['completed', 'failed', 'aborted', 'timeout', 'stale']);

  function indexActiveExternalWorkers(snapshot) {
    const map = new Map();
    const raw = Array.isArray(snapshot?.active)
      ? snapshot.active
      : (Array.isArray(snapshot?.activeWorkers) ? snapshot.activeWorkers : []);
    if (!raw.length) return map;
    const seenKeys = new Set();
    for (const worker of raw) {
      if (!worker || typeof worker !== 'object') continue;
      const parentId = String(worker.parentConversationId || '').trim();
      if (!parentId) continue;
      const status = String(worker.status || '').trim();
      if (TERMINAL_EXTERNAL_WORKER_STATUSES.has(status)) continue;
      if (status !== 'running' && worker.stillRunning !== true) continue;
      const sessionId = String(worker.sessionId || worker.runId || '').trim();
      const dedupeKey = sessionId ? `${parentId}\0${sessionId}` : `${parentId}\0${seenKeys.size}`;
      if (seenKeys.has(dedupeKey)) continue;
      seenKeys.add(dedupeKey);
      const hasPendingQuestion = Boolean(worker.pendingQuestion && typeof worker.pendingQuestion === 'object');
      const updatedAtMs = Math.max(Number(worker.updatedAt) || 0, Number(worker.startedAt) || 0);
      let entry = map.get(parentId);
      if (!entry) {
        entry = { count: 0, waitingCount: 0, latestUpdatedAtMs: 0, workers: [] };
        map.set(parentId, entry);
      }
      entry.count += 1;
      if (hasPendingQuestion) entry.waitingCount += 1;
      if (updatedAtMs > entry.latestUpdatedAtMs) entry.latestUpdatedAtMs = updatedAtMs;
      entry.workers.push({
        sessionId,
        role: String(worker.role || '').trim(),
        model: String(worker.model || '').trim(),
        backend: String(worker.backend || '').trim(),
        hasPendingQuestion
      });
    }
    return map;
  }

  function externalWorkersMapSig(extMap) {
    if (!extMap || extMap.size === 0) return '';
    return [...extMap.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([cid, info]) => `${cid}:${info.count}:${info.waitingCount}:${info.workers.map(w => w.role || w.model).join(',')}`)
      .join('|');
  }

  const SAFE_CONVERSATION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9_~-]{0,127}$/;

  function extractConversationIdFromHref(href, { allowComposite = true } = {}) {
    if (typeof href !== 'string' || !href) return '';
    const match = href.match(/^\/c\/([^/?#]+)(?:[/?#]|$)/);
    if (!match) return '';
    const parts = allowComposite ? match[1].split('+') : [match[1]];
    let first = '';
    for (let i = 0; i < parts.length; i++) {
      if (!parts[i]) return '';
      let decoded;
      try { decoded = decodeURIComponent(parts[i]); } catch { return ''; }
      if (!SAFE_CONVERSATION_ID_RE.test(decoded)) return '';
      if (i === 0) first = decoded;
    }
    return first;
  }

  function extractRowConversationId(row) {
    if (!row) return '';
    const href = row.querySelector?.('a[href^="/c/"]')?.getAttribute?.('href') || '';
    return extractConversationIdFromHref(href)
      || String(row.getAttribute?.('data-cascade-id') || row.dataset?.cascadeId || '').trim();
  }

  function isOwnInteractiveEl(el) {
    if (!el) return false;
    const tag = String(el.tagName || '').toUpperCase();
    if (tag === 'BUTTON' || tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return true;
    return el.getAttribute?.('role') === 'button';
  }

  function isInteractiveEl(el, root = null) {
    if (!el) return false;
    if (isOwnInteractiveEl(el)) return true;
    if (root) {
      for (let cur = el.parentElement; cur && cur !== root; cur = cur.parentElement) {
        if (isOwnInteractiveEl(cur)) return true;
      }
      return false;
    }
    return Boolean(el.closest?.('button,[role="button"]'));
  }

  function findNativeSpinners(row) {
    if (!row || typeof row.querySelectorAll !== 'function') return [];
    const candidates = [...row.querySelectorAll('*')];
    const matches = [];
    const hasRelatedMatch = el => matches.some(m => m === el || m.contains?.(el) || el.contains?.(m));
    for (let i = candidates.length - 1; i >= 0; i--) {
      const el = candidates[i];
      if (!el || el === row) continue;
      if (el.closest?.('[data-agy-powertools-root]')) continue;
      const nearestRowContainer = el.closest?.('.agy-sidebar-row,[data-testid="subagent-node"]');
      if (nearestRowContainer && nearestRowContainer !== row) continue;
      if (isInteractiveEl(el, row)) continue;
      if (hasRelatedMatch(el)) continue;
      const tag = String(el.tagName || '').toUpperCase();
      if (tag === 'A' || tag === 'PATH' || tag === 'CIRCLE' || tag === 'RECT' || tag === 'G' || tag === 'DEFS') continue;
      if (el.querySelector?.('button,[role="button"],a[href]')) continue;
      const text = String(el.textContent || '').trim();
      if (text) continue;

      // Case 1: SVG with 4+ dot primitives (2x2 dot spinner)
      if (tag === 'SVG') {
        const dots = el.querySelectorAll?.('circle,rect,ellipse') || [];
        if (dots.length >= 4) {
          const rect = el.getBoundingClientRect?.();
          if (!rect || (rect.width <= 32 && rect.height <= 32)) {
            matches.push(el);
            continue;
          }
        }
      } else {
        // Case 2: 2x2 HTML dot grid container (4 empty dot children, small footprint)
        const kids = el.children ? [...el.children] : [];
        if (kids.length === 4 && kids.every(k => !String(k.textContent || '').trim() && !isInteractiveEl(k, row))) {
          const rect = el.getBoundingClientRect?.();
          if (!rect || (rect.width <= 32 && rect.height <= 32)) {
            matches.push(el);
            continue;
          }
        }
      }

      // Case 3: Explicit spinner/running/loading testid or aria-label with empty text
      const cls = typeof el.className === 'string'
        ? el.className
        : String(el.className?.baseVal || el.getAttribute?.('class') || '');
      const marker = `${el.getAttribute?.('data-testid') || ''} ${el.getAttribute?.('aria-label') || ''} ${cls}`;
      if (/(?:dot[-_ ]?spinner|loading[-_ ]?dots|running[-_ ]?indicator|status[-_ ]?spinner|four[-_ ]?dots)/i.test(marker)) {
        const rect = el.getBoundingClientRect?.();
        if (!rect || (rect.width <= 32 && rect.height <= 32)) {
          matches.push(el);
        }
      }
    }
    return matches;
  }

  function findNativeSpinner(row) {
    return findNativeSpinners(row)[0] || null;
  }

  const DEFAULT_LIST_HEIGHT = 212;
  const MIN_LIST_HEIGHT = 88;
  const LIST_HEIGHT_STORAGE_KEY = 'agy-powertools:sidebar-running-group-height';
  const PREVIEW_CACHE_LIMIT = 40;
  const NATIVE_TIP_SELECTOR = '[role="tooltip"],.react-tooltip,[data-radix-popper-content-wrapper],[data-floating-ui-portal],[data-base-ui-portal]';
  const NATIVE_PORTAL_ROOT_SELECTOR = '[data-floating-ui-portal],[data-base-ui-portal],[data-radix-popper-content-wrapper],.react-tooltip';

  function cleanPreviewText(raw) {
    return String(raw || '')
      .replace(/!\[([^\]]*)\]\([^)]+\)/g, '$1')
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[`*_~#>]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  function formatHoverTime(ms, nowMs = Date.now()) {
    const val = Number(ms);
    if (!Number.isFinite(val) || val <= 0) return '';
    const d = new Date(val);
    if (Number.isNaN(d.getTime())) return '';
    const pad = n => String(n).padStart(2, '0');
    const hhmm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    const now = new Date(nowMs);
    if (d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate()) {
      return hhmm;
    }
    return `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hhmm}`;
  }

  function extractConversationPreview(reply) {
    if (!reply || typeof reply !== 'object') return null;
    const turns = Array.isArray(reply.turns) ? reply.turns : [];
    const lastTurn = turns.length ? turns[turns.length - 1] : null;
    const prompt = String(lastTurn?.prompt || lastTurn?.promptTitle || '').trim();
    const assistantPreview = String(lastTurn?.assistantPreview || '').trim();
    const progress = reply.progress && typeof reply.progress === 'object' ? reply.progress : null;
    const progressText = progress?.status === 'running'
      ? String(progress.phaseDetail || progress.current || progress.title || '').trim()
      : '';
    const timeMs = Number(lastTurn?.completedAtMs || lastTurn?.startedAtMs || 0);
    if (!prompt && !assistantPreview && !progressText && !turns.length) return null;
    return {
      turnCount: turns.length,
      turnNumber: Number(lastTurn?.turnNumber || turns.length || 0),
      prompt: prompt.slice(0, 220),
      assistantPreview: assistantPreview.slice(0, 320),
      progressText: progressText.slice(0, 180),
      timeMs: Number.isFinite(timeMs) && timeMs > 0 ? timeMs : 0
    };
  }

  function isTooltipPortalEl(el) {
    if (!el || typeof el.getAttribute !== 'function') return false;
    if (el.getAttribute('role') === 'tooltip') return true;
    if (el.hasAttribute?.('data-radix-popper-content-wrapper') || el.hasAttribute?.('data-floating-ui-portal') || el.hasAttribute?.('data-base-ui-portal')) return true;
    return typeof el.className === 'string' && /\breact-tooltip\b/.test(el.className);
  }

  function createSidebarMonitor(env) {
    const R = globalThis.React;
    const h = R?.createElement;
    const doc = env.document || globalThis.document;
    const win = env.window || doc?.defaultView || (typeof window !== 'undefined' ? window : null);
    let style = null;

    let collapsed = false;
    let disposed = false;
    let storeUnsub = null, storeRevision = 0;
    let runningSnapshot, unreadSnapshot, sideQuestionSnapshot, activeChildMapSnapshot;
    let storeTimer = null;
    let lastRowSyncKey = '';
    let lastDocAttrKey = '';
    const listeners = new Set();
    let monitorRev = 0;
    const emitMonitor = () => {
      monitorRev++;
      for (const fn of listeners) {
        try { fn(); } catch {}
      }
    };
    const subscribe = fn => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    };

    const getStorage = () => {
      try { return win?.localStorage || globalThis.localStorage || null; } catch { return null; }
    };
    const maxListHeightLimit = () => Math.max(480, Math.min(900, Math.floor((Number(win?.innerHeight) || 900) * 0.72)));
    const clampListHeight = value => {
      const num = Math.round(Number(value));
      if (!Number.isFinite(num) || num <= 0) return DEFAULT_LIST_HEIGHT;
      return Math.max(MIN_LIST_HEIGHT, Math.min(maxListHeightLimit(), num));
    };
    const readStoredListHeight = () => {
      try {
        const raw = getStorage()?.getItem?.(LIST_HEIGHT_STORAGE_KEY);
        if (raw == null || raw === '') return DEFAULT_LIST_HEIGHT;
        const num = Number(raw);
        return Number.isFinite(num) && num > 0 ? clampListHeight(num) : DEFAULT_LIST_HEIGHT;
      } catch { return DEFAULT_LIST_HEIGHT; }
    };
    const writeStoredListHeight = value => {
      try {
        const storage = getStorage();
        if (!storage) return;
        if (value == null || value === DEFAULT_LIST_HEIGHT) storage.removeItem?.(LIST_HEIGHT_STORAGE_KEY);
        else storage.setItem?.(LIST_HEIGHT_STORAGE_KEY, String(clampListHeight(value)));
      } catch {}
    };
    let listMaxHeight = readStoredListHeight();
    let isResizing = false;
    let activeResizeCleanup = null;
    const setListHeight = (next, persist = false) => {
      const clamped = next == null ? DEFAULT_LIST_HEIGHT : clampListHeight(next);
      if (persist) writeStoredListHeight(next == null ? null : clamped);
      if (clamped !== listMaxHeight) {
        listMaxHeight = clamped;
        emitMonitor();
      }
    };
    const startResize = event => {
      if (disposed || !event) return;
      if (event.button !== undefined && event.button !== 0) return;
      event.preventDefault?.();
      event.stopPropagation?.();
      hideHoverCard(false);
      activeResizeCleanup?.();
      const handleEl = event.currentTarget;
      const listEl = handleEl?.parentElement?.querySelector?.('.pt-run-list') || doc?.querySelector?.('[data-testid="agy-sidebar-running-list"]') || null;
      const prevMaxHeight = listMaxHeight;
      const rectHeight = Number(listEl?.getBoundingClientRect?.()?.height || 0);
      const startHeight = rectHeight > 0 ? Math.round(rectHeight) : listMaxHeight;
      const startY = Number(event.clientY || 0);
      const pointerId = typeof event.pointerId === 'number' ? event.pointerId : null;
      if (pointerId !== null) {
        try { handleEl?.setPointerCapture?.(pointerId); } catch {}
      }
      const targetWin = win || doc;
      const prevCursor = doc?.body?.style?.cursor || '';
      const prevUserSelect = doc?.body?.style?.userSelect || '';
      if (doc?.body?.style) {
        doc.body.style.cursor = 'row-resize';
        doc.body.style.userSelect = 'none';
      }
      isResizing = true;
      emitMonitor();
      let latestHeight = startHeight;
      const onMove = moveEvent => {
        if (disposed) return;
        const clientY = Number(moveEvent?.clientY);
        if (!Number.isFinite(clientY)) return;
        latestHeight = clampListHeight(startHeight + (clientY - startY));
        setListHeight(latestHeight, false);
      };
      const cleanup = (commit = true) => {
        targetWin?.removeEventListener?.('pointermove', onMove);
        targetWin?.removeEventListener?.('pointerup', onUp);
        targetWin?.removeEventListener?.('pointercancel', onCancel);
        targetWin?.removeEventListener?.('mousemove', onMove);
        targetWin?.removeEventListener?.('mouseup', onUp);
        targetWin?.removeEventListener?.('blur', onBlur);
        targetWin?.removeEventListener?.('keydown', onKeyDown);
        if (pointerId !== null) {
          try {
            if (handleEl?.hasPointerCapture?.(pointerId)) handleEl.releasePointerCapture(pointerId);
          } catch {}
        }
        if (doc?.body?.style) {
          doc.body.style.cursor = prevCursor;
          doc.body.style.userSelect = prevUserSelect;
        }
        activeResizeCleanup = null;
        if (isResizing) {
          isResizing = false;
          if (commit && !disposed) setListHeight(latestHeight, true);
          else emitMonitor();
        }
      };
      const onUp = () => cleanup(true);
      const onCancel = () => cleanup(true);
      const onBlur = () => cleanup(true);
      const onKeyDown = keyEvent => {
        if (keyEvent?.key === 'Escape') {
          keyEvent.preventDefault?.();
          setListHeight(prevMaxHeight, false);
          cleanup(false);
        }
      };
      activeResizeCleanup = () => cleanup(false);
      targetWin?.addEventListener?.('pointermove', onMove);
      targetWin?.addEventListener?.('pointerup', onUp);
      targetWin?.addEventListener?.('pointercancel', onCancel);
      targetWin?.addEventListener?.('mousemove', onMove);
      targetWin?.addEventListener?.('mouseup', onUp);
      targetWin?.addEventListener?.('blur', onBlur);
      targetWin?.addEventListener?.('keydown', onKeyDown);
    };

    const uiText = (zh, en) => {
      if (typeof env.uiText === 'function') return env.uiText(zh, en);
      const lang = env.options?.()?.language || 'zh-CN';
      if (globalThis.__agyI18n?.uiText) return globalThis.__agyI18n.uiText(zh,en,lang);
      if (lang === 'en') return en;
      return lang === 'zh-TW' && typeof globalThis.__agyToZhTw === 'function' ? globalThis.__agyToZhTw(zh) : zh;
    };

    const previewCache = new Map();
    const previewStateCache = new Map();
    const previewInflight = new Map();
    const suppressedNativeTips = new Set();
    let hoverCard = null;
    let hoverTimer = null;
    let nativeTipTimer = null;
    let lastHoverHideAt = 0;
    let hoverSessionId = 0;
    let hoveredItemId = '';
    let hoveredItemTitle = '';
    let hoveredSource = '';
    let hoveredAnchor = null;
    let hoveredViaFocus = false;
    let hoverMoveGuardAttached = false;
    let nativeTipObserver = null;
    let nativeRowHoverCleanup = null;

    const rememberPreviewState = (id, reply) => {
      if (!id || !reply) return;
      previewStateCache.delete(id);
      previewStateCache.set(id, reply);
      if (previewStateCache.size > PREVIEW_CACHE_LIMIT) previewStateCache.delete(previewStateCache.keys().next().value);
    };

    const getCachedPreview = id => {
      if (!id) return null;
      if (typeof env.getCachedConversationPreview === 'function') {
        const fromEnv = env.getCachedConversationPreview(id);
        if (fromEnv) return fromEnv;
      }
      const cached = previewStateCache.get(id);
      return cached ? extractConversationPreview(cached) : null;
    };

    const loadPreview = id => {
      if (!id || disposed) return Promise.resolve(null);
      if (typeof env.loadConversationPreview === 'function') {
        return Promise.resolve(env.loadConversationPreview(id));
      }
      if (typeof env.request !== 'function') return Promise.resolve(null);
      if (previewInflight.has(id)) return previewInflight.get(id);
      const cached = previewStateCache.get(id) || null;
      const knownRev = Number(cached?.stateRev || 0);
      const task = Promise.resolve(env.request('state', {
        conversationId: id,
        execution: env.adapter?.executionState?.(id),
        ...(knownRev ? { knownRev } : {})
      }, 6000))
        .then(reply => {
          if (reply && !reply.unchanged) {
            rememberPreviewState(id, reply);
            return extractConversationPreview(reply);
          }
          return extractConversationPreview(cached);
        })
        .catch(() => extractConversationPreview(cached))
        .finally(() => previewInflight.delete(id));
      previewInflight.set(id, task);
      return task;
    };

    const createSvgIcon = kind => {
      if (typeof doc?.createElementNS !== 'function') return null;
      const ns = 'http://www.w3.org/2000/svg';
      const svg = doc.createElementNS(ns, 'svg');
      svg.setAttribute?.('width', '12');
      svg.setAttribute?.('height', '12');
      svg.setAttribute?.('viewBox', '0 0 16 16');
      svg.setAttribute?.('fill', 'none');
      svg.setAttribute?.('stroke', 'currentColor');
      svg.setAttribute?.('stroke-width', '1.4');
      svg.setAttribute?.('stroke-linecap', 'round');
      svg.setAttribute?.('stroke-linejoin', 'round');
      svg.setAttribute?.('aria-hidden', 'true');
      const path = doc.createElementNS(ns, 'path');
      if (kind === 'folder') {
        path.setAttribute?.('d', 'M2 4.2A1.2 1.2 0 0 1 3.2 3h3.1l1.3 1.4h5.2A1.2 1.2 0 0 1 14 5.6v6.2a1.2 1.2 0 0 1-1.2 1.2H3.2A1.2 1.2 0 0 1 2 11.8V4.2Z');
        svg.append?.(path);
      } else {
        const circle = doc.createElementNS(ns, 'circle');
        circle.setAttribute?.('cx', '8');
        circle.setAttribute?.('cy', '8');
        circle.setAttribute?.('r', '5.75');
        path.setAttribute?.('d', 'M8 4.8V8l2.2 1.4');
        svg.append?.(circle);
        svg.append?.(path);
      }
      return svg;
    };

    const removeStaleHoverCards = keep => {
      try {
        const nodes = doc?.querySelectorAll?.('.pt-run-hover-card,[data-testid="agy-sidebar-hover-card"]') || [];
        for (const stale of nodes) {
          if (stale && stale !== keep) stale.remove?.();
        }
      } catch {}
    };

    const ensureHoverCard = () => {
      if (hoverCard && hoverCard.isConnected !== false) {
        removeStaleHoverCards(hoverCard);
        return hoverCard;
      }
      removeStaleHoverCards(null);
      if (typeof doc?.createElement !== 'function' || !doc?.body) return null;
      hoverCard = doc.createElement('div');
      hoverCard.className = 'pt-run-hover-card';
      hoverCard.setAttribute?.('role', 'tooltip');
      hoverCard.setAttribute?.('aria-hidden', 'true');
      hoverCard.setAttribute?.('data-testid', 'agy-sidebar-hover-card');
      hoverCard.setAttribute?.('data-agy-powertools-root', 'sidebar-hover-card');
      doc.body.append?.(hoverCard);
      return hoverCard;
    };

    const restoreSuppressedNativeTips = () => {
      if (nativeTipTimer) {
        clearTimeout(nativeTipTimer);
        nativeTipTimer = null;
      }
      if (nativeTipObserver) {
        try { nativeTipObserver.disconnect(); } catch {}
        nativeTipObserver = null;
      }
      for (const el of suppressedNativeTips) {
        try { el.removeAttribute?.('data-agy-native-hc-suppressed'); } catch {}
      }
      suppressedNativeTips.clear();
    };

    const suppressMatchingNativeTips = (anchor, titleText) => {
      if (!anchor || !doc?.body) return;
      const mark = el => {
        if (!el || el === hoverCard || el.closest?.('[data-agy-powertools-root]') || el.contains?.(anchor)) return;
        if (el.getAttribute?.('data-agy-native-hc-suppressed') === 'true') return;
        el.setAttribute?.('data-agy-native-hc-suppressed', 'true');
        suppressedNativeTips.add(el);
      };
      const refIds = new Set();
      const collectRefs = node => {
        if (!node || typeof node.getAttribute !== 'function') return;
        for (const attr of ['aria-describedby', 'data-tooltip-id']) {
          const val = node.getAttribute(attr);
          if (val) for (const id of String(val).split(/\s+/)) if (id) refIds.add(id);
        }
      };
      collectRefs(anchor);
      collectRefs(anchor.parentElement);
      const link = anchor.querySelector?.('a[href^="/c/"]');
      collectRefs(link);
      for (const id of refIds) {
        const tipEl = doc.getElementById?.(id);
        if (tipEl) mark(tipEl);
      }
      const needle = String(titleText || '').trim();
      const candidates = new Set();
      if (typeof doc.querySelectorAll === 'function') {
        for (const el of doc.querySelectorAll(NATIVE_TIP_SELECTOR)) candidates.add(el);
      }
      for (const child of (doc.body.children || [])) {
        if (isTooltipPortalEl(child)) candidates.add(child);
      }
      for (const el of candidates) {
        if (!el || el === hoverCard || el.closest?.('[data-agy-powertools-root]') || el.contains?.(anchor)) continue;
        const txt = String(el.textContent || '').trim();
        if (!txt || txt.length > 600) continue;
        const hasTitle = Boolean(needle && txt.includes(needle));
        const hasMetaMarker = /(?:Updated\s+\d|更新于\s+\d|Working|Unread|未读|进行中)/.test(txt);
        if (!hasTitle && !hasMetaMarker) continue;
        mark(el);
      }
    };

    const startNativeTipSuppression = (anchor, titleText) => {
      restoreSuppressedNativeTips();
      suppressMatchingNativeTips(anchor, titleText);
      const MO = globalThis.MutationObserver;
      if (typeof MO === 'function' && anchor) {
        const targets = [];
        const link = anchor.querySelector?.('a[href^="/c/"]');
        if (anchor !== doc?.body && anchor !== doc?.documentElement) {
          targets.push({ node: anchor, opts: { attributes: true, attributeFilter: ['aria-describedby', 'data-tooltip-id', 'data-state'] } });
        }
        if (link && link !== anchor && link !== doc?.body && link !== doc?.documentElement) {
          targets.push({ node: link, opts: { attributes: true, attributeFilter: ['aria-describedby', 'data-tooltip-id', 'data-state'] } });
        }
        const portalRoot = typeof doc?.querySelector === 'function' ? doc.querySelector(NATIVE_PORTAL_ROOT_SELECTOR) : null;
        if (portalRoot && portalRoot !== hoverCard && portalRoot !== doc?.body && portalRoot !== doc?.documentElement && !portalRoot.closest?.('[data-agy-powertools-root]') && !portalRoot.contains?.(anchor)) {
          targets.push({ node: portalRoot, opts: { childList: true } });
        }
        // Antigravity adds a new portal to the body for each card. Only direct children are watched, and only during a hover.
        if (doc?.body) targets.push({ node: doc.body, opts: { childList: true } });
        if (targets.length) {
          const suppressNow = () => {
            if (!disposed && hoveredSource === 'native' && hoveredAnchor) {
              suppressMatchingNativeTips(hoveredAnchor, hoveredItemTitle);
            }
          };
          nativeTipObserver = new MO(() => {
            suppressNow();
            // The portal can be filled after it is added. This still runs before the next paint.
            globalThis.requestAnimationFrame?.(suppressNow);
          });
          for (const { node, opts } of targets) {
            try { nativeTipObserver.observe(node, opts); } catch {}
          }
        }
      }
      nativeTipTimer = setTimeout(() => {
        nativeTipTimer = null;
        if (!disposed && hoveredSource === 'native' && hoveredAnchor) {
          suppressMatchingNativeTips(hoveredAnchor, hoveredItemTitle);
        }
      }, 320);
    };

    const positionHoverCard = anchor => {
      if (!hoverCard || !anchor || typeof anchor.getBoundingClientRect !== 'function') return;
      const rect = anchor.getBoundingClientRect();
      if (!rect || (!rect.width && !rect.height)) return;
      const groupRect = anchor.closest?.('.pt-run-group,aside,nav,[role="navigation"],.bg-sidebar,[data-testid="sidebar"]')?.getBoundingClientRect?.() || rect;
      const vw = Math.max(320, Number(win?.innerWidth) || doc?.documentElement?.clientWidth || 1280);
      const vh = Math.max(240, Number(win?.innerHeight) || doc?.documentElement?.clientHeight || 800);
      const cr = typeof hoverCard.getBoundingClientRect === 'function' ? hoverCard.getBoundingClientRect() : null;
      const cw = Math.max(220, Number(cr?.width || hoverCard.offsetWidth || 296));
      const ch = Math.max(64, Number(cr?.height || hoverCard.offsetHeight || 120));
      const gap = 10, pad = 10;
      let left = Math.max(rect.right, groupRect.right || rect.right) + gap;
      if (left + cw > vw - pad && rect.left - cw - gap >= pad) {
        left = rect.left - cw - gap;
      }
      left = Math.max(pad, Math.min(vw - cw - pad, left));
      const top = Math.max(pad, Math.min(vh - ch - pad, rect.top - 4));
      if (hoverCard.style) {
        hoverCard.style.left = `${Math.round(left)}px`;
        hoverCard.style.top = `${Math.round(top)}px`;
      }
    };

    const renderHoverCardContent = (item, preview) => {
      const card = ensureHoverCard();
      if (!card || typeof doc?.createElement !== 'function') return;
      while (card.firstChild) card.firstChild.remove?.();
      card.textContent = '';

      const titleEl = doc.createElement('div');
      titleEl.className = 'pt-run-hc-title';
      titleEl.textContent = item.title || item.id;
      card.append?.(titleEl);

      const metaEl = doc.createElement('div');
      metaEl.className = 'pt-run-hc-meta';
      const appendMetaRow = (iconNode, textStr) => {
        const row = doc.createElement('div');
        row.className = 'pt-run-hc-row';
        const iconWrap = doc.createElement('span');
        iconWrap.className = 'pt-run-hc-row-icon';
        if (iconNode) iconWrap.append?.(iconNode);
        const txt = doc.createElement('span');
        txt.className = 'pt-run-hc-row-text';
        txt.textContent = textStr;
        row.append?.(iconWrap);
        row.append?.(txt);
        metaEl.append?.(row);
      };

      if (item.projectName) {
        appendMetaRow(createSvgIcon('folder'), item.projectName);
      }
      const updatedStr = formatHoverTime(item.updatedAtMs);
      if (updatedStr) {
        appendMetaRow(createSvgIcon('clock'), `${uiText('更新于', 'Updated')} ${updatedStr}`);
      }
      if (item.status === 'running' || item.preview) {
        const sp = doc.createElement('span');
        sp.className = 'pt-run-spinner';
        for (let i = 0; i < 4; i++) {
          const d = doc.createElement('span');
          d.className = 'pt-run-spinner-dot';
          sp.append?.(d);
        }
        const statusLabel = item.activeSubagents > 0
          ? `${uiText('进行中', 'Working')} (${uiText(`${item.activeSubagents} 子任务`, `${item.activeSubagents} sub`)})`
          : uiText('进行中', 'Working');
        appendMetaRow(sp, statusLabel);
      } else if (item.status && item.status !== 'idle' && item.status !== 'read') {
        const dot = doc.createElement('span');
        dot.className = 'pt-run-hc-status-dot';
        if (item.status === 'waiting' || (item.status === 'external' && item.externalWaiting > 0)) {
          dot.setAttribute?.('data-tone', 'waiting');
        } else if (item.status === 'stopping') {
          dot.setAttribute?.('data-tone', 'stopping');
        } else if (item.status === 'external') {
          dot.setAttribute?.('data-tone', 'external');
        }
        let label;
        if (item.status === 'waiting') label = uiText('待确认', 'Waiting');
        else if (item.status === 'stopping') label = uiText('停止中', 'Stopping');
        else if (item.status === 'external') {
          const extLabel = item.externalWaiting > 0
            ? uiText('等待回复', 'Waiting for reply')
            : uiText('外部子智能体后台运行中', 'External subagents running in background');
          const extCount = Number(item.externalWorkers) || 0;
          label = extCount > 1 ? `${extLabel} (${extCount})` : extLabel;
        } else {
          label = uiText('未读', 'Unread');
        }
        appendMetaRow(dot, label);
      }
      if (item.status !== 'external' && item.externalWorkers > 0) {
        const dot = doc.createElement('span');
        dot.className = 'pt-run-hc-status-dot';
        dot.setAttribute?.('data-tone', item.externalWaiting > 0 ? 'waiting' : 'external');
        const extLabel = item.externalWaiting > 0
          ? uiText('等待回复', 'Waiting for reply')
          : uiText('外部子智能体后台运行中', 'External subagents running in background');
        appendMetaRow(dot, item.externalWorkers > 1 ? `${extLabel} (${item.externalWorkers})` : extLabel);
      }
      if (metaEl.children?.length) card.append?.(metaEl);

      const promptText = cleanPreviewText(preview?.prompt);
      const replyText = cleanPreviewText(preview?.assistantPreview || preview?.progressText);
      if (promptText || replyText) {
        const prevBox = doc.createElement('div');
        prevBox.className = 'pt-run-hc-preview';
        prevBox.setAttribute?.('data-testid', 'agy-sidebar-hover-preview');
        if (promptText) {
          const pEl = doc.createElement('div');
          pEl.className = 'pt-run-hc-prompt';
          pEl.textContent = promptText;
          prevBox.append?.(pEl);
        }
        if (replyText) {
          const rEl = doc.createElement('div');
          rEl.className = 'pt-run-hc-reply';
          rEl.textContent = replyText;
          prevBox.append?.(rEl);
        }
        const footLeft = preview?.turnCount > 0 ? `${preview.turnNumber || preview.turnCount} / ${preview.turnCount}` : '';
        const footRight = formatHoverTime(preview?.timeMs || item.updatedAtMs);
        if (footLeft || footRight) {
          const footEl = doc.createElement('div');
          footEl.className = 'pt-run-hc-foot';
          const leftSpan = doc.createElement('span');
          leftSpan.textContent = footLeft;
          const rightSpan = doc.createElement('span');
          rightSpan.textContent = footRight;
          footEl.append?.(leftSpan);
          footEl.append?.(rightSpan);
          prevBox.append?.(footEl);
        }
        card.append?.(prevBox);
      }
      card.setAttribute?.('aria-hidden', 'false');
      card.setAttribute?.('data-open', 'true');
      positionHoverCard(hoveredAnchor);
    };

    const isPointerStillHovering = target => (
      typeof target?.matches === 'function'
        ? (() => { try { return Boolean(target.matches(':hover')); } catch { return true; } })()
        : true
    );

    const isPointOutsideTarget = (target, x, y, tol = 2) => {
      if (typeof x !== 'number' || typeof y !== 'number' || !Number.isFinite(x) || !Number.isFinite(y)) return false;
      if (typeof target?.getBoundingClientRect !== 'function') return false;
      const rect = target.getBoundingClientRect();
      if (!rect) return false;
      const left = Number(rect.left);
      const top = Number(rect.top);
      const width = Number(rect.width);
      const height = Number(rect.height);
      const right = Number.isFinite(Number(rect.right)) ? Number(rect.right) : (Number.isFinite(left) && Number.isFinite(width) ? left + width : NaN);
      const bottom = Number.isFinite(Number(rect.bottom)) ? Number(rect.bottom) : (Number.isFinite(top) && Number.isFinite(height) ? top + height : NaN);
      if (!width && !height) return true;
      if (!Number.isFinite(left) || !Number.isFinite(right) || !Number.isFinite(top) || !Number.isFinite(bottom)) return false;
      return x < left - tol || x > right + tol || y < top - tol || y > bottom + tol;
    };

    const onActivePointerMove = event => {
      if (!hoveredAnchor) { detachHoverMoveGuard(); return; }
      if (hoveredAnchor.isConnected === false) { hideHoverCard(true); return; }
      const x = event?.clientX;
      const y = event?.clientY;
      const rawTarget = event?.target;
      const targetEl = rawTarget && typeof rawTarget.closest === 'function' ? rawTarget : rawTarget?.parentElement;
      const targetAnchor = hoveredSource === 'native'
        ? targetEl?.closest?.('.agy-sidebar-row')
        : targetEl?.closest?.('.pt-run-item');
      if (
        typeof x === 'number' && typeof y === 'number'
        && Number.isFinite(x) && Number.isFinite(y)
        && isPointOutsideTarget(hoveredAnchor, x, y, 2)
        && rawTarget !== hoveredAnchor
        && !hoveredAnchor.contains?.(rawTarget)
        && targetAnchor !== hoveredAnchor
      ) {
        hideHoverCard(true);
      }
    };

    const attachHoverMoveGuard = () => {
      if (hoverMoveGuardAttached || disposed || typeof doc?.addEventListener !== 'function') return;
      hoverMoveGuardAttached = true;
      doc.addEventListener('pointermove', onActivePointerMove, { capture: true, passive: true });
    };

    const detachHoverMoveGuard = () => {
      if (!hoverMoveGuardAttached) return;
      hoverMoveGuardAttached = false;
      doc?.removeEventListener?.('pointermove', onActivePointerMove, { capture: true });
    };

    const hideHoverCard = (markWarm = false) => {
      if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
      detachHoverMoveGuard();
      hoverSessionId++;
      hoveredItemId = '';
      hoveredItemTitle = '';
      hoveredSource = '';
      hoveredAnchor = null;
      hoveredViaFocus = false;
      restoreSuppressedNativeTips();
      const wasOpen = hoverCard?.getAttribute?.('data-open') === 'true';
      if (hoverCard) {
        hoverCard.removeAttribute?.('data-open');
        hoverCard.setAttribute?.('aria-hidden', 'true');
      }
      if (markWarm && wasOpen) lastHoverHideAt = Date.now();
    };

    const showHoverCard = (item, anchor, source = 'group', viaFocus = false) => {
      if (disposed || !item || !anchor || anchor.isConnected === false) {
        hideHoverCard(false);
        return;
      }
      const session = ++hoverSessionId;
      hoveredItemId = item.id;
      hoveredItemTitle = item.title || '';
      hoveredSource = source;
      hoveredAnchor = anchor;
      hoveredViaFocus = Boolean(viaFocus);
      attachHoverMoveGuard();
      if (source === 'native') startNativeTipSuppression(anchor, item.title || '');
      else restoreSuppressedNativeTips();
      const cacheKey = `${item.id}:${item.stepCount || 0}:${item.updatedAtMs || 0}`;
      let cachedEntry = null;
      if (previewCache.has(cacheKey)) {
        cachedEntry = previewCache.get(cacheKey);
        previewCache.delete(cacheKey);
        previewCache.set(cacheKey, cachedEntry);
      }
      const immediatePreview = cachedEntry || (item.preview ? null : getCachedPreview(item.id) || null);
      renderHoverCardContent(item, immediatePreview);
      if (item.preview || previewCache.has(cacheKey)) return;
      if (typeof env.loadConversationPreview !== 'function' && typeof env.request !== 'function') return;
      loadPreview(item.id)
        .then(preview => {
          if (
            disposed
            || session !== hoverSessionId
            || hoveredItemId !== item.id
            || hoveredAnchor !== anchor
            || anchor.isConnected === false
          ) return;
          if (!hoveredViaFocus && !isPointerStillHovering(anchor)) {
            hideHoverCard(false);
            return;
          }
          if (preview) {
            previewCache.delete(cacheKey);
            previewCache.set(cacheKey, preview);
            if (previewCache.size > PREVIEW_CACHE_LIMIT) previewCache.delete(previewCache.keys().next().value);
            renderHoverCardContent(item, preview);
          }
        })
        .catch(() => {});
    };

    const scheduleHoverCard = (item, anchor, immediate = false, source = 'group', viaFocus = false) => {
      if (disposed || !item || !anchor || anchor.isConnected === false) return;
      if (doc?.querySelector?.('[data-testid="agy-conv-context-menu"],[data-testid="agy-conv-rename-dialog"],[data-testid="agy-conv-delete-dialog"]')) {
        hideHoverCard(false);
        return;
      }
      if (hoverTimer) { clearTimeout(hoverTimer); hoverTimer = null; }
      const pendingSession = ++hoverSessionId;
      hoveredItemId = item.id;
      hoveredItemTitle = item.title || '';
      hoveredSource = source;
      hoveredAnchor = anchor;
      hoveredViaFocus = Boolean(viaFocus);
      attachHoverMoveGuard();
      const warm = Boolean(hoverCard?.getAttribute?.('data-open') === 'true' || (Date.now() - lastHoverHideAt) < 360);
      if (immediate || warm) {
        showHoverCard(item, anchor, source, viaFocus);
        return;
      }
      hoverTimer = setTimeout(() => {
        hoverTimer = null;
        if (
          disposed
          || pendingSession !== hoverSessionId
          || hoveredAnchor !== anchor
          || hoveredItemId !== item.id
          || anchor.isConnected === false
        ) {
          if (hoveredAnchor === anchor && anchor.isConnected === false) hideHoverCard(false);
          return;
        }
        if (!hoveredViaFocus && !isPointerStillHovering(anchor)) {
          hideHoverCard(false);
          return;
        }
        showHoverCard(item, anchor, source, hoveredViaFocus);
      }, 150);
    };

    const getExternalWorkerMap = () => {
      const opts = env.options?.() || {};
      if (!opts.enabled || !opts.externalSubagents) return new Map();
      return indexActiveExternalWorkers(typeof env.externalWorkers === 'function' ? env.externalWorkers() : null);
    };
    const mergeExternalInfo = (item, ext) => {
      if (!item || !ext || ext.count <= 0) return item;
      return {
        ...item,
        externalWorkers: ext.count,
        externalWaiting: ext.waitingCount,
        externalWorkerList: ext.workers
      };
    };

    const resolveNativeRowItem = (cid, row) => {
      if (!cid) return null;
      const extMap = getExternalWorkerMap();
      const ext = extMap.get(cid) || null;
      const activeId = env.currentId?.() || '';
      const focused = typeof env.isWindowFocused === 'function'
        ? Boolean(env.isWindowFocused())
        : (typeof doc?.hasFocus === 'function' ? doc.hasFocus() : true);
      const extraIds = typeof env.unfocusedFinishedIds === 'function' ? env.unfocusedFinishedIds() : null;
      const fromAdapter = typeof env.adapter?.conversationSummary === 'function'
        ? env.adapter.conversationSummary(cid, activeId, focused, extraIds)
        : null;
      if (fromAdapter) {
        if (ext && fromAdapter.status === 'idle') return mergeExternalInfo({ ...fromAdapter, status: 'external' }, ext);
        return mergeExternalInfo(fromAdapter, ext);
      }
      const runningHit = getRunningItems().find(it => it.id === cid);
      if (runningHit) return mergeExternalInfo(runningHit, ext);
      const unreadHit = getUnreadItems().find(it => it.id === cid);
      if (unreadHit) return mergeExternalInfo(unreadHit, ext);
      const dirEntry = env.adapter?.conversationDirectory?.()?.byId?.[cid] || null;
      const linkText = String(row?.querySelector?.('a[href^="/c/"]')?.textContent || '').trim();
      return mergeExternalInfo({
        id: cid,
        title: dirEntry?.title || linkText || cid,
        projectId: dirEntry?.projectId || '',
        projectName: dirEntry?.projectName || '',
        status: ext ? 'external' : 'idle',
        activeSubagents: 0,
        stepCount: 0,
        updatedAtMs: Math.max(dirEntry?.updatedAtMs || 0, ext?.latestUpdatedAtMs || 0)
      }, ext);
    };

    const ensureNativeRowHoverListeners = () => {
      if (disposed || nativeRowHoverCleanup || typeof doc?.addEventListener !== 'function') return;
      const hasActiveHover = () => Boolean(hoveredAnchor || hoveredItemId || hoverTimer || hoverCard?.getAttribute?.('data-open') === 'true');
      const onPointerOver = event => {
        if (disposed) return;
        const rawTarget = event?.target;
        const target = rawTarget && typeof rawTarget.closest === 'function' ? rawTarget : rawTarget?.parentElement;
        if (!target || typeof target.closest !== 'function') {
          if (hasActiveHover()) hideHoverCard(true);
          return;
        }
        const groupItem = target.closest('.pt-run-item');
        if (groupItem) {
          if (hoveredSource === 'native' || (hoveredSource === 'group' && hoveredAnchor && hoveredAnchor !== groupItem)) {
            hideHoverCard(true);
          }
          return;
        }
        const row = target.closest('.agy-sidebar-row');
        if (!row) {
          if (hasActiveHover()) hideHoverCard(true);
          return;
        }
        if (target.closest('button,[role="button"],input,select,textarea')) {
          if (hasActiveHover()) hideHoverCard(true);
          return;
        }
        const cid = extractRowConversationId(row);
        if (!cid) {
          if (hasActiveHover()) hideHoverCard(true);
          return;
        }
        if (hoveredSource === 'native' && hoveredItemId === cid && hoveredAnchor === row && (hoverCard?.getAttribute?.('data-open') === 'true' || hoverTimer)) return;
        const item = resolveNativeRowItem(cid, row);
        if (!item) {
          if (hasActiveHover()) hideHoverCard(true);
          return;
        }
        scheduleHoverCard(item, row, false, 'native', false);
      };
      const onPointerOut = event => {
        if (hoveredSource !== 'native' || !hoveredAnchor) return;
        const rawNext = event?.relatedTarget;
        const next = rawNext && typeof rawNext.closest === 'function' ? rawNext : rawNext?.parentElement;
        if (next && typeof next.closest === 'function') {
          const nextRow = next.closest('.agy-sidebar-row');
          if (nextRow === hoveredAnchor && !next.closest('button,[role="button"],input,select,textarea')) return;
        }
        hideHoverCard(true);
      };
      const onKeyDown = event => {
        if (event?.key === 'Escape' && hasActiveHover()) hideHoverCard(false);
      };
      const onDismiss = () => {
        if (hasActiveHover()) hideHoverCard(false);
      };
      const onVisibilityChange = () => {
        if (doc.hidden !== false && hasActiveHover()) hideHoverCard(false);
      };
      doc.addEventListener('pointerover', onPointerOver, true);
      doc.addEventListener('pointerout', onPointerOut, true);
      doc.addEventListener('pointerdown', onDismiss, true);
      doc.addEventListener('pointercancel', onDismiss, true);
      doc.addEventListener('scroll', onDismiss, true);
      doc.addEventListener('keydown', onKeyDown, true);
      doc.addEventListener('visibilitychange', onVisibilityChange);
      doc.documentElement?.addEventListener?.('pointerleave', onDismiss);
      doc.documentElement?.addEventListener?.('mouseleave', onDismiss);
      win?.addEventListener?.('blur', onDismiss);
      nativeRowHoverCleanup = () => {
        detachHoverMoveGuard();
        doc.removeEventListener?.('pointerover', onPointerOver, true);
        doc.removeEventListener?.('pointerout', onPointerOut, true);
        doc.removeEventListener?.('pointerdown', onDismiss, true);
        doc.removeEventListener?.('pointercancel', onDismiss, true);
        doc.removeEventListener?.('scroll', onDismiss, true);
        doc.removeEventListener?.('keydown', onKeyDown, true);
        doc.removeEventListener?.('visibilitychange', onVisibilityChange);
        doc.documentElement?.removeEventListener?.('pointerleave', onDismiss);
        doc.documentElement?.removeEventListener?.('mouseleave', onDismiss);
        win?.removeEventListener?.('blur', onDismiss);
        nativeRowHoverCleanup = null;
      };
    };

    function getRunningItems(extMapOverride) {
      const opts = env.options?.() || {};
      if (!opts.enabled) return [];
      const activeId = env.currentId?.() || '';
      const preview = Boolean(env.sidebarBeamPreview?.());
      const extMap = extMapOverride instanceof Map ? extMapOverride : getExternalWorkerMap();
      const extSig = externalWorkersMapSig(extMap);
      const key = JSON.stringify([storeRevision, activeId, preview, opts.language, extSig]);
      const state = env.adapter?.sidebarCacheState?.('running');
      if (state && runningSnapshot?.state === state && runningSnapshot.key === key) return runningSnapshot.items;
      const raw = typeof env.adapter?.runningConversations === 'function'
        ? env.adapter.runningConversations()
        : [];
      const seen = new Set();
      const items = Array.isArray(raw)
        ? raw.map(item => {
            if (!item || typeof item !== 'object') return item;
            if (item.id && !item.preview) seen.add(item.id);
            const ext = item.id ? extMap.get(item.id) : null;
            return ext ? mergeExternalInfo(item, ext) : item;
          })
        : [];
      if (extMap.size > 0) {
        const dir = env.adapter?.conversationDirectory?.() || { byId: {} };
        for (const [cid, ext] of extMap) {
          if (seen.has(cid)) continue;
          seen.add(cid);
          const meta = dir.byId?.[cid] || null;
          items.push({
            id: cid,
            title: meta?.title || cid,
            projectId: meta?.projectId || '',
            projectName: meta?.projectName || '',
            status: 'external',
            activeSubagents: 0,
            stepCount: 0,
            updatedAtMs: Math.max(meta?.updatedAtMs || 0, ext.latestUpdatedAtMs || 0),
            isCurrent: Boolean(activeId && activeId === cid),
            externalWorkers: ext.count,
            externalWaiting: ext.waitingCount,
            externalWorkerList: ext.workers
          });
        }
      }
      if (preview && items.length === 0) {
        const dir = env.adapter?.conversationDirectory?.() || { byId: {} };
        const meta = activeId ? dir.byId?.[activeId] : null;
        items.push({
          id: activeId || '__preview__',
          title: meta?.title || uiText('预览：进行中的会话', 'Preview: Active conversation'),
          projectId: meta?.projectId || '',
          projectName: meta?.projectName || uiText('流光预览', 'Beam preview'),
          status: 'running',
          activeSubagents: 0,
          stepCount: 0,
          updatedAtMs: Date.now(),
          isCurrent: Boolean(activeId),
          preview: true
        });
      }
      runningSnapshot = state ? { state, key, items } : null;
      return items;
    }

    function getUnreadItems() {
      if (typeof env.adapter?.unreadConversations !== 'function') return [];
      const activeId = env.currentId?.() || '';
      const focused = typeof env.isWindowFocused === 'function'
        ? Boolean(env.isWindowFocused())
        : (typeof doc?.hasFocus === 'function' ? doc.hasFocus() : true);
      const extraIds = typeof env.unfocusedFinishedIds === 'function' ? env.unfocusedFinishedIds() : null;
      const key = JSON.stringify([storeRevision, activeId, focused, extraIds]);
      const state = env.adapter?.sidebarCacheState?.('unread');
      if (state && unreadSnapshot?.state === state && unreadSnapshot.key === key) return unreadSnapshot.items;
      const raw = env.adapter.unreadConversations(activeId, focused, extraIds);
      const items = Array.isArray(raw) ? raw.slice() : [];
      unreadSnapshot = state ? { state, key, items } : null;
      return items;
    }

    const retainedItems = new Map();
    const retainedSideQuestions = new Map();
    const lastSeenUnread = new Map();
    const lastSeenActive = new Map();
    // Track conversations whose main body was actually active, distinguishing remote finishes from idle /btw or zombie-subagent parents.
    const lastSeenMainActive = new Set();
    const pendingFinish = new Map();
    const viewedFinished = new Map();
    const dismissed = new Map();
    const activeOrder = new Map();
    let nextActiveOrder = 1;
    let dismissedRev = 0;
    let activeSideQuestions = new Map();
    const unreadSideQuestions = new Map();
    const retainedLimit = 20;
    const retainedSideQuestionLimit = 40;
    const auxLimit = 64;
    let pointerInGroup = false;
    const sunkRead = new Set();

    const keepReadEnabled = opts => Boolean(opts?.enabled && opts.sidebarRunningGroup && opts.sidebarRunningGroupKeepRead);
    const isActiveStatus = status => status === 'waiting' || status === 'stopping' || status === 'running' || status === 'external';
    const isTerminalReason = reason => [1, 2, 3, 6, 11].includes(reason);
    const pruneMap = (map, limit = auxLimit) => {
      while (map.size > limit) map.delete(map.keys().next().value);
    };
    const deleteDismissed = id => {
      if (dismissed.delete(id)) {
        dismissedRev++;
        sideQuestionSnapshot = null;
      }
    };
    const readSummaries = () => {
      try {
        const s = env.adapter?.store?.()?.getState?.()?.trajectorySummaries?.summaries;
        return s && typeof s === 'object' ? s : null;
      } catch {
        return null;
      }
    };
    const classifySummaryFinish = (id, summaries) => {
      if (!summaries) return 'unknown';
      const s = summaries[id];
      if (!s || typeof s !== 'object') return 'unknown';
      const st = Number(s.status || 0);
      const termReason = s.latestExecutorTerminationReason ?? s.terminationReason;
      const waiting = Array.isArray(s.waitingSteps) && s.waitingSteps.length > 0;
      const hasChildren = Boolean(s.hasRunningSubagents || s.hasActiveChildren);
      if (st === 1 && !waiting && !hasChildren && (!s.notFullyIdle || isTerminalReason(termReason))) return 'finished';
      if (st === 2 || st === 3 || st === 4 || waiting || hasChildren || Boolean(s.notFullyIdle)) return 'active';
      return 'unknown';
    };
    // Check whether the conversation was already viewed remotely, matching native-client.js second-level unread semantics.
    const isExternallyViewed = (id, summaries) => {
      if (classifySummaryFinish(id, summaries) !== 'finished') return false;
      const s = summaries?.[id];
      if (!s || s.annotations?.markedAsUnread) return false;
      const modifiedSec = Number(s.lastModifiedTime?.seconds || s.trajectoryMetadata?.createdAt?.seconds || s.createdTime?.seconds || 0);
      const viewedSec = Number(s.annotations?.lastUserViewTime?.seconds || 0);
      return Number.isFinite(modifiedSec) && Number.isFinite(viewedSec)
        && modifiedSec > 0 && viewedSec > 0 && viewedSec >= modifiedSec;
    };
    const isInvalidated = (id, dirById, summaries) => {
      if (dirById?.[id]?.archived) return true;
      const s = summaries?.[id];
      return Boolean(s && (s.killed === true || s.annotations?.archived === true));
    };
    const recordDismissed = (id, { atMs = 0, stepCount = 0, hard = false, fromActive = false, wasMarked = false } = {}) => {
      if (!id) return;
      const prev = dismissed.get(id);
      dismissed.set(id, {
        atMs: Math.max(prev?.atMs || 0, atMs || 0),
        stepCount: Math.max(prev?.stepCount || 0, stepCount || 0),
        hard: Boolean(hard || prev?.hard),
        fromActive: Boolean(fromActive),
        wasMarked: Boolean(wasMarked)
      });
      dismissedRev++;
      sideQuestionSnapshot = null;
      pruneMap(dismissed);
    };
    const isActiveDismissed = (id, item) => {
      const entry = dismissed.get(id);
      if (!entry || !entry.fromActive) return false;
      if ((item?.updatedAtMs || 0) > entry.atMs || (item?.stepCount || 0) > entry.stepCount) return false;
      if (!entry.hard && !entry.wasMarked && Boolean(item?.markedAsUnread)) return false;
      return true;
    };
    const noteViewedFinished = id => {
      if (!id || !keepReadEnabled(env.options?.()) || dismissed.has(id)) return false;
      if (retainedItems.has(id) && !lastSeenActive.has(id)) return false;
      const summaries = readSummaries();
      const dirById = env.adapter?.conversationDirectory?.()?.byId || null;
      if (isInvalidated(id, dirById, summaries)) return false;
      const dirEntry = dirById?.[id] || null;
      const fallback = lastSeenActive.get(id) || pendingFinish.get(id)?.item || lastSeenUnread.get(id)?.item || {
        id,
        title: dirEntry?.title || id,
        projectId: dirEntry?.projectId || '',
        projectName: dirEntry?.projectName || '',
        status: 'read',
        activeSubagents: 0,
        stepCount: 0,
        updatedAtMs: dirEntry?.updatedAtMs || 0
      };
      viewedFinished.set(id, fallback);
      pruneMap(viewedFinished);
      return true;
    };
    const clearRetentionState = () => {
      retainedItems.clear();
      retainedSideQuestions.clear();
      lastSeenUnread.clear();
      lastSeenActive.clear();
      lastSeenMainActive.clear();
      pendingFinish.clear();
      viewedFinished.clear();
      if (dismissed.size) { dismissed.clear(); dismissedRev++; }
      activeOrder.clear();
      activeSideQuestions.clear();
      unreadSideQuestions.clear();
      pointerInGroup = false;
      sideQuestionSnapshot = null;
    };
    const rememberRead = (item, keepRead) => {
      if (!item?.id) return;
      if (keepRead && retainedItems.has(item.id)) return;
      const { sideQuestions, carrierOnly, sideQuestionCarrier, externalWorkers, externalWaiting, externalWorkerList, ...parent } = item;
      retainedItems.set(item.id, { ...parent, status: 'read', activeSubagents: 0 });
    };
    const rememberReadSideQuestion = (parent, question) => {
      if (!parent?.id || !question?.id) return;
      const { sideQuestions, carrierOnly, sideQuestionCarrier, ...parentSnapshot } = parent;
      const existing = retainedSideQuestions.get(question.id);
      const cleanParent = { ...parentSnapshot, status: 'read', activeSubagents: 0 };
      retainedSideQuestions.delete(question.id);
      retainedSideQuestions.set(question.id, {
        parent: existing?.parent ? { ...existing.parent, ...cleanParent } : cleanParent,
        question: {
          ...(existing?.question || {}),
          ...question,
          id: question.id,
          parentId: parent.id,
          title: question.title || existing?.question?.title || '',
          updatedAtMs: question.updatedAtMs || existing?.question?.updatedAtMs || parent.updatedAtMs || 0,
          status: 'read'
        }
      });
      while (retainedSideQuestions.size > retainedSideQuestionLimit) {
        retainedSideQuestions.delete(retainedSideQuestions.keys().next().value);
      }
    };
    const removeUnreadSideQuestions = parentId => {
      sideQuestionSnapshot = null;
      for (const [id, entry] of unreadSideQuestions) {
        if (entry.parent.id === parentId) unreadSideQuestions.delete(id);
      }
    };
    const removeRetainedSideQuestions = parentId => {
      let removed = false;
      for (const [id, entry] of retainedSideQuestions) {
        if (entry.parent.id === parentId) {
          retainedSideQuestions.delete(id);
          removed = true;
        }
      }
      return removed;
    };
    function collectUnreadSideQuestions(running, enabled, activeId) {
      const focused = env.isWindowFocused?.() ?? doc?.hasFocus?.() ?? true;
      if (sideQuestionSnapshot?.running === running && sideQuestionSnapshot.enabled === enabled &&
          sideQuestionSnapshot.activeId === activeId && sideQuestionSnapshot.focused === focused &&
          sideQuestionSnapshot.dismissedRev === dismissedRev) return sideQuestionSnapshot.byParent;
      const byParent = new Map();
      sideQuestionSnapshot = { running, enabled, activeId, focused, dismissedRev, byParent };
      if (!enabled) {
        activeSideQuestions.clear();
        unreadSideQuestions.clear();
        return byParent;
      }
      const next = new Map();
      const suppressedActive = new Set();
      for (const parent of running) {
        if (parent?.id && !parent.preview && isActiveDismissed(parent.id, parent)) {
          suppressedActive.add(parent.id);
          continue;
        }
        for (const question of parent.sideQuestions || []) {
          next.set(question.id, { parent, question });
          unreadSideQuestions.delete(question.id);
          retainedSideQuestions.delete(question.id);
        }
      }
      for (const [id, entry] of activeSideQuestions) {
        if (suppressedActive.has(entry.parent.id)) continue;
        if (next.has(id) || (focused && entry.parent.id === activeId)) continue;
        retainedSideQuestions.delete(id);
        unreadSideQuestions.set(id, { parent: entry.parent, question: { ...entry.question, status: 'unread' } });
        if (unreadSideQuestions.size > retainedLimit) unreadSideQuestions.delete(unreadSideQuestions.keys().next().value);
      }
      activeSideQuestions = next;
      for (const entry of unreadSideQuestions.values()) {
        if (suppressedActive.has(entry.parent.id)) continue;
        const list = byParent.get(entry.parent.id) || [];
        list.push(entry);
        byParent.set(entry.parent.id, list);
      }
      return byParent;
    }

    const flushNonCurrentRetained = () => {
      if (pointerInGroup || !retainedItems.size || keepReadEnabled(env.options?.())) return false;
      const activeId = env.currentId?.() || '';
      let changed = false;
      for (const id of [...retainedItems.keys()]) {
        if (id !== activeId) {
          retainedItems.delete(id);
          changed = true;
        }
      }
      return changed;
    };

    const retainUnreadItem = item => {
      if (!item?.id || item.preview || item.carrierOnly) return;
      const opts = env.options?.() || {};
      const keepRead = keepReadEnabled(opts);
      if (!opts.enabled || !opts.sidebarRunningGroup || (!opts.sidebarRunningGroupKeepUnread && !keepRead)) return;
      if (item.status !== 'unread' && item.status !== 'read') return;
      if (dismissed.get(item.id)?.hard) return;
      deleteDismissed(item.id);
      if (keepRead) {
        if (item.status === 'unread') {
          if (item.sideQuestionCarrier) rememberRead(item, true);
          else lastSeenUnread.set(item.id, { item: lastSeenUnread.get(item.id)?.item || item, viewed: true });
        }
      } else {
        rememberRead(item, false);
      }
    };

    const clearRetained = id => {
      if (!id) return false;
      let sideAtMs = 0;
      for (const map of [retainedSideQuestions, unreadSideQuestions, activeSideQuestions]) {
        for (const entry of map.values()) {
          if (entry.parent?.id === id) sideAtMs = Math.max(sideAtMs, entry.parent?.updatedAtMs || 0);
        }
      }
      removeUnreadSideQuestions(id);
      const removedRetainedSide = removeRetainedSideQuestions(id);
      for (const [sqId, entry] of activeSideQuestions) {
        if (entry.parent.id === id) activeSideQuestions.delete(sqId);
      }
      const prevRetained = retainedItems.get(id);
      const prevActive = lastSeenActive.get(id);
      const prevUnread = lastSeenUnread.get(id)?.item;
      const removedRetained = retainedItems.delete(id);
      const removedSeen = lastSeenUnread.delete(id) || viewedFinished.delete(id) || pendingFinish.delete(id);
      lastSeenActive.delete(id);
      lastSeenMainActive.delete(id);
      const dirEntry = env.adapter?.conversationDirectory?.()?.byId?.[id] || null;
      recordDismissed(id, {
        atMs: Math.max(prevRetained?.updatedAtMs || 0, prevActive?.updatedAtMs || 0, prevUnread?.updatedAtMs || 0, sideAtMs, dirEntry?.updatedAtMs || 0),
        stepCount: Math.max(prevRetained?.stepCount || 0, prevActive?.stepCount || 0, prevUnread?.stepCount || 0),
        hard: true,
        fromActive: Boolean(prevActive),
        wasMarked: Boolean((prevActive || prevUnread || prevRetained)?.markedAsUnread)
      });
      return removedRetained || removedRetainedSide || removedSeen;
    };

    function activeMachineFilter() {
      const filter = env.machineFilter?.();
      return filter?.active?.() && env.adapter?.canFilterSidebarItems?.() !== false ? filter : null;
    }

    function getGroupItems(running = getRunningItems()) {
      // Keep retention, native row decorations and ordering independent of the view.
      const items = collectGroupItems(running);
      const filter = activeMachineFilter();
      return filter ? items.filter(item => filter.matches(item)) : items;
    }

    function collectGroupItems(running) {
      const opts = env.options?.() || {};
      if (!opts.enabled || !opts.sidebarRunningGroup) {
        clearRetentionState();
        return [];
      }
      const keepUnread = Boolean(opts.sidebarRunningGroupKeepUnread);
      const keepRead = keepReadEnabled(opts);
      const unread = keepUnread || keepRead ? getUnreadItems() : [];
      const activeId = env.currentId?.() || '';
      const focused = typeof env.isWindowFocused === 'function'
        ? Boolean(env.isWindowFocused())
        : (typeof doc?.hasFocus === 'function' ? doc.hasFocus() : true);
      const finishedChildren = collectUnreadSideQuestions(running, keepUnread || keepRead, activeId);
      const runningById = new Map();
      const unreadById = new Map();
      for (const item of running) {
        if (item?.id && !item.preview) runningById.set(item.id, item);
      }
      for (const item of unread) {
        if (item?.id && !runningById.has(item.id)) unreadById.set(item.id, item);
      }
      const isLive = id => runningById.has(id) || unreadById.has(id);

      for (const id of [...activeOrder.keys()]) {
        if (!runningById.has(id)) activeOrder.delete(id);
      }
      const newActive = [];
      for (const [id, item] of runningById) {
        if (!activeOrder.has(id)) newActive.push(item);
      }
      if (newActive.length > 1) {
        newActive.sort((a, b) => ((b.updatedAtMs || 0) - (a.updatedAtMs || 0)) || String(a.id).localeCompare(String(b.id)));
      }
      for (const item of newActive) activeOrder.set(item.id, nextActiveOrder++);

      for (const [id, entry] of [...dismissed.entries()]) {
        const runItem = runningById.get(id);
        if (runItem) {
          if (!entry.fromActive || !isActiveDismissed(id, runItem)) deleteDismissed(id);
          continue;
        }
        const unreadItem = unreadById.get(id);
        if (unreadItem) {
          const advanced = !entry.fromActive && (unreadItem.updatedAtMs || 0) > entry.atMs;
          const newlyMarked = !entry.hard && !entry.wasMarked && Boolean(unreadItem.markedAsUnread);
          if (advanced || newlyMarked) {
            deleteDismissed(id);
          } else {
            entry.fromActive = false;
            entry.atMs = Math.max(entry.atMs, unreadItem.updatedAtMs || 0);
            entry.wasMarked = Boolean(unreadItem.markedAsUnread);
          }
        }
      }

      let dirLoaded = false, cachedDirById = null;
      const getDirById = () => {
        if (!dirLoaded) {
          dirLoaded = true;
          cachedDirById = env.adapter?.conversationDirectory?.()?.byId || null;
        }
        return cachedDirById;
      };
      let summariesLoaded = false, cachedSummaries = null;
      const getSummaries = () => {
        if (!summariesLoaded) {
          summariesLoaded = true;
          cachedSummaries = readSummaries();
        }
        return cachedSummaries;
      };

      if (!keepUnread && !keepRead) {
        retainedItems.clear();
        retainedSideQuestions.clear();
        lastSeenUnread.clear();
        lastSeenActive.clear();
        lastSeenMainActive.clear();
        pendingFinish.clear();
        viewedFinished.clear();
        if (dismissed.size) { dismissed.clear(); dismissedRev++; sideQuestionSnapshot = null; }
      } else {
        if (!keepRead) {
          retainedSideQuestions.clear();
          lastSeenActive.clear();
          lastSeenMainActive.clear();
          pendingFinish.clear();
          viewedFinished.clear();
          if (dismissed.size) { dismissed.clear(); dismissedRev++; sideQuestionSnapshot = null; }
        }
        for (const [id, entry] of [...lastSeenUnread.entries()]) {
          if (isLive(id)) continue;
          lastSeenUnread.delete(id);
          const confirmed = viewedFinished.delete(id);
          if (dismissed.has(id)) continue;
          const dir = getDirById(), summaries = getSummaries();
          if ((id === activeId || (!keepRead && pointerInGroup) || (keepRead && (entry.viewed || confirmed || isExternallyViewed(id, summaries))))
            && !isInvalidated(id, dir, summaries)) {
            rememberRead(entry.item, keepRead);
          }
        }
        if (keepRead) {
          for (const [id, item] of [...lastSeenActive.entries()]) {
            if (runningById.has(id)) continue;
            lastSeenActive.delete(id);
            const sawMainActive = lastSeenMainActive.delete(id);
            if (unreadById.has(id) || dismissed.has(id)) continue;
            const dir = getDirById(), summaries = getSummaries();
            if (isInvalidated(id, dir, summaries)) { viewedFinished.delete(id); continue; }
            if (viewedFinished.delete(id)) { rememberRead(item, true); continue; }
            const localFocused = id === activeId && focused;
            // When not locally focused, require that the main conversation was active and is not a /btw carrier before checking remote view state.
            if (!localFocused && (!sawMainActive || finishedChildren.has(id))) continue;
            const verdict = classifySummaryFinish(id, summaries);
            if (verdict === 'finished') {
              if (localFocused || isExternallyViewed(id, summaries)) rememberRead(item, true);
            } else if (verdict === 'unknown') {
              pendingFinish.set(id, { item, requireViewed: !localFocused });
              pruneMap(pendingFinish);
            }
          }
          for (const [id, entry] of [...pendingFinish.entries()]) {
            if (isLive(id) || dismissed.has(id)) { pendingFinish.delete(id); continue; }
            const dir = getDirById(), summaries = getSummaries();
            if (isInvalidated(id, dir, summaries)) { pendingFinish.delete(id); viewedFinished.delete(id); continue; }
            if (viewedFinished.delete(id)) { pendingFinish.delete(id); rememberRead(entry.item, true); continue; }
            const verdict = classifySummaryFinish(id, summaries);
            if (verdict === 'finished') {
              pendingFinish.delete(id);
              if (!(entry.requireViewed && finishedChildren.has(id))
                && (!entry.requireViewed || (id === activeId && focused) || isExternallyViewed(id, summaries))) {
                rememberRead(entry.item, true);
              }
            } else if (verdict === 'active') pendingFinish.delete(id);
          }
          for (const [id, fallback] of [...viewedFinished.entries()]) {
            if (isLive(id)) continue;
            viewedFinished.delete(id);
            if (dismissed.has(id) || !fallback || isInvalidated(id, getDirById(), getSummaries())) continue;
            rememberRead(fallback, true);
          }
        }
        const retainedHitUnread = new Set();
        for (const id of [...retainedItems.keys()]) {
          const invalidated = isInvalidated(id, getDirById(), getSummaries());
          if (keepRead && !invalidated && unreadById.has(id)) retainedHitUnread.add(id);
          if (isLive(id) || invalidated || (!keepRead && !pointerInGroup && id !== activeId)) {
            retainedItems.delete(id);
          }
        }
        if (keepRead) {
          for (const [id, item] of runningById) {
            if (!dismissed.has(id)) {
              lastSeenActive.set(id, item);
              if (classifySummaryFinish(id, getSummaries()) === 'active') lastSeenMainActive.add(id);
            }
          }
        }
        for (const [id, item] of unreadById) {
          if (dismissed.has(id)) { lastSeenUnread.delete(id); continue; }
          const prev = lastSeenUnread.get(id);
          const viewed = Boolean(keepRead && (prev?.viewed || retainedHitUnread.has(id) || viewedFinished.delete(id)));
          lastSeenUnread.set(id, { item, viewed });
        }
      }

      while (keepRead && retainedItems.size > retainedLimit) retainedItems.delete(retainedItems.keys().next().value);

      const seen = new Set();
      const merged = [];
      const retainedSideByParent = new Map();
      if (keepRead && retainedSideQuestions.size > 0) {
        for (const [sqId, entry] of [...retainedSideQuestions.entries()]) {
          if (activeSideQuestions.has(sqId) || unreadSideQuestions.has(sqId)) {
            retainedSideQuestions.delete(sqId);
            continue;
          }
          const parentId = entry?.parent?.id;
          if (!parentId || isInvalidated(parentId, getDirById(), getSummaries())) {
            retainedSideQuestions.delete(sqId);
            continue;
          }
          const list = retainedSideByParent.get(parentId) || [];
          list.push(entry);
          retainedSideByParent.set(parentId, list);
        }
      }
      const mergeSideQuestions = item => {
        const activeList = Array.isArray(item.sideQuestions) ? item.sideQuestions : [];
        const finished = finishedChildren.get(item.id) || [];
        const retained = retainedSideByParent.get(item.id) || [];
        if (!activeList.length && !finished.length && !retained.length) return item;
        const seenQ = new Set();
        const combined = [];
        const pushQuestion = q => {
          if (!q?.id || seenQ.has(q.id)) return;
          seenQ.add(q.id);
          combined.push(q);
        };
        for (const q of activeList) pushQuestion(q);
        for (const entry of finished) pushQuestion(entry.question);
        for (const entry of retained) pushQuestion(entry.question);
        return combined.length ? { ...item, sideQuestions: combined } : item;
      };
      const addItem = item => {
        seen.add(item.id);
        merged.push(mergeSideQuestions(item));
      };
      for (const item of running) {
        if (!item?.id || item.preview) continue;
        addItem(item);
      }
      if (keepUnread) {
        for (const item of unread) {
          if (!item?.id || seen.has(item.id)) continue;
          addItem(item);
        }
      }
      const dirById = (retainedItems.size > 0 || finishedChildren.size > 0 || retainedSideByParent.size > 0)
        ? getDirById()
        : null;
      const hydrateParent = item => {
        const fresh = dirById?.[item.id];
        return fresh ? {
          ...item,
          title: fresh.title || item.title,
          projectId: fresh.projectId || item.projectId,
          projectName: fresh.projectName || item.projectName,
          updatedAtMs: fresh.updatedAtMs || item.updatedAtMs
        } : item;
      };
      for (const item of retainedItems.values()) {
        if (!item?.id || seen.has(item.id)) continue;
        addItem(hydrateParent(item));
      }
      for (const [id, finished] of finishedChildren) {
        if (seen.has(id)) continue;
        if (isInvalidated(id, getDirById(), getSummaries())) {
          removeUnreadSideQuestions(id);
          continue;
        }
        const { sideQuestions, carrierOnly, ...parent } = finished[0].parent;
        addItem(hydrateParent({ ...parent, status: 'unread', activeSubagents: 0, sideQuestionCarrier: true }));
      }
      for (const [id, retained] of retainedSideByParent) {
        if (seen.has(id)) continue;
        const { sideQuestions, sideQuestionCarrier, ...parent } = retained[0].parent;
        addItem(hydrateParent({ ...parent, status: 'read', activeSubagents: 0, carrierOnly: true }));
      }
      if (!merged.length) return running;
      // Read conversations sink below running ones, but no row moves while the pointer is in the group.
      if (!pointerInGroup) {
        sunkRead.clear();
        for (const item of merged) if (keepRead && item.status === 'read' && item.id !== activeId) sunkRead.add(item.id);
      }
      const rank = item => item.status === 'read' ? (sunkRead.has(item.id) ? 4 : 1)
        : ({ waiting: 0, unread: 1, stopping: 2, running: 3 })[item.status] ?? 5;
      return merged.sort((a, b) => {
        const rankDiff = rank(a) - rank(b);
        if (rankDiff) return rankDiff;
        if (isActiveStatus(a.status)) {
          const orderDiff = (activeOrder.get(a.id) || 0) - (activeOrder.get(b.id) || 0);
          if (orderDiff) return orderDiff;
        }
        return ((b.updatedAtMs || 0) - (a.updatedAtMs || 0)) || String(a.id).localeCompare(String(b.id));
      });
    }

    function syncDocAttributes() {
      if (disposed || !doc?.documentElement) return;
      const opts = env.options?.() || {};
      const active = Boolean(opts.enabled);
      const beamOn = Boolean(active && opts.sidebarRunningBeam);
      const palette = resolveEffectivePalette(opts);
      const beamStyle = resolveEffectiveStyle(opts);
      const rawTone = beamOn && palette === 'quota' ? String(env.quotaTone?.() || '') : '';
      const quotaTone = QUOTA_TONE_DEFS[rawTone] ? rawTone : '';
      const hideSpinner = Boolean(beamOn && opts.sidebarHideNativeSpinner);
      const speed = Math.max(0.25, Math.min(2, (Number(opts.sidebarRunningBeamSpeed) || 100) / 100));
      const key = `${beamOn ? palette : ''}|${beamOn ? beamStyle : ''}|${beamOn ? speed : ''}|${quotaTone}|${hideSpinner ? 1 : 0}`;
      if (key === lastDocAttrKey) return;
      lastDocAttrKey = key;
      if (beamOn) {
        doc.documentElement.setAttribute?.('data-agy-sb-palette', palette);
        doc.documentElement.setAttribute?.('data-agy-sb-style', beamStyle);
        doc.documentElement.style?.setProperty?.('--agy-sb-beam-speed', String(speed));
      } else {
        doc.documentElement.removeAttribute?.('data-agy-sb-palette');
        doc.documentElement.removeAttribute?.('data-agy-sb-style');
        doc.documentElement.style?.removeProperty?.('--agy-sb-beam-speed');
      }
      if (quotaTone) doc.documentElement.setAttribute?.('data-agy-sb-quota-tone', quotaTone);
      else doc.documentElement.removeAttribute?.('data-agy-sb-quota-tone');
      if (hideSpinner) doc.documentElement.setAttribute?.('data-agy-sb-hide-spinner', 'true');
      else doc.documentElement.removeAttribute?.('data-agy-sb-hide-spinner');
    }

    const GROUP_METRIC_VARS = [
      '--pt-run-slot-pad-x',
      '--pt-run-title-size',
      '--pt-run-title-weight',
      '--pt-run-title-lh',
      '--pt-run-title-color',
      '--pt-run-pad-x',
      '--pt-run-group-offset-start',
      '--pt-run-group-offset-end',
      '--pt-run-head-size',
      '--pt-run-head-weight',
      '--pt-run-head-color',
      '--pt-run-head-lh',
      '--pt-run-head-pad-start',
      '--pt-run-head-pad-end',
      '--pt-run-row-height',
      '--pt-run-row-radius',
      '--pt-run-compact-pad-top',
      '--pt-run-compact-pad-bottom',
      '--pt-run-compact-pad-start',
      '--pt-run-compact-pad-end'
    ];
    function applyOpacityToColor(color, opacity) {
      if (!color || !Number.isFinite(opacity) || opacity >= 0.99 || opacity <= 0) return color;
      const rgbaMatch = color.match(/^rgba?\(\s*([\d.]+)\s*[,\s]\s*([\d.]+)\s*[,\s]\s*([\d.]+)(?:\s*[,/]\s*([\d.]+%?))?\s*\)$/i);
      if (rgbaMatch) {
        let baseAlpha = 1;
        if (rgbaMatch[4] != null) {
          baseAlpha = rgbaMatch[4].endsWith('%') ? parseFloat(rgbaMatch[4]) / 100 : parseFloat(rgbaMatch[4]);
        }
        if (Number.isFinite(baseAlpha)) {
          const alpha = Math.max(0.05, Math.min(1, Math.round(baseAlpha * opacity * 1000) / 1000));
          return `rgba(${rgbaMatch[1]}, ${rgbaMatch[2]}, ${rgbaMatch[3]}, ${alpha})`;
        }
      }
      const pct = Math.max(5, Math.min(100, Math.round(opacity * 100)));
      return `color-mix(in srgb, ${color} ${pct}%, transparent)`;
    }
    const COMPACT_METRIC_VARS = [
      '--pt-run-row-height',
      '--pt-run-row-radius',
      '--pt-run-compact-pad-top',
      '--pt-run-compact-pad-bottom',
      '--pt-run-compact-pad-start',
      '--pt-run-compact-pad-end'
    ];
    const RAIL_METRIC_VARS = [
      '--pt-run-slot-pad-x',
      '--pt-run-group-offset-start',
      '--pt-run-group-offset-end',
      '--pt-run-head-pad-start',
      '--pt-run-head-pad-end',
      '--pt-run-compact-pad-start',
      '--pt-run-compact-pad-end'
    ];
    const NATIVE_SECTION_HEADING_RE = /^(?:Projects|Conversations|Chats|Pinned|Recent|项目|項目|会话|會話|已置顶|已釘選)$/i;
    let lastGroupMetricKey = '';
    let cachedGroupMetrics = {};
    let lastGroupThemeKey = '';
    let lastGroupWeightKey = '';
    let lastGroupSlotKey = '';
    function clearNativeGroupMetrics() {
      lastGroupMetricKey = '';
      cachedGroupMetrics = {};
      lastGroupThemeKey = '';
      lastGroupWeightKey = '';
      lastGroupSlotKey = '';
      const styleDecl = doc?.documentElement?.style;
      if (!styleDecl?.removeProperty) return;
      for (const name of GROUP_METRIC_VARS) styleDecl.removeProperty(name);
    }
    function syncNativeGroupMetrics(opts, activeId) {
      if (disposed || !doc?.documentElement?.style?.setProperty) return;
      if (!opts.enabled || !opts.sidebarRunningGroup) {
        if (lastGroupMetricKey) clearNativeGroupMetrics();
        return;
      }
      const getStyle = typeof win?.getComputedStyle === 'function'
        ? el => win.getComputedStyle(el)
        : (typeof globalThis.getComputedStyle === 'function' ? el => globalThis.getComputedStyle(el) : null);
      if (!getStyle) return;
      const docEl = doc.documentElement;
      const isDark = Boolean(docEl.classList?.contains?.('dark') || /\bdark\b/.test(String(docEl.className || '')));
      const cssActive = typeof globalThis.__agyCustomCssAppliedActive === 'boolean'
        ? globalThis.__agyCustomCssAppliedActive
        : Boolean(opts.customCssEnabled);
      const cssTheme = typeof globalThis.__agyCustomCssAppliedTheme === 'string' && globalThis.__agyCustomCssAppliedTheme
        ? globalThis.__agyCustomCssAppliedTheme
        : (opts.customCssTheme || 'default');
      const cssKey = cssActive ? `${cssTheme}|${globalThis.__agyCustomCssAppliedRev ?? ''}` : '';
      const themeKey = `${isDark ? 1 : 0}|${docEl.getAttribute?.('data-theme') || ''}|${docEl.getAttribute?.('data-color-mode') || ''}|${cssKey}`;
      const weightKey = `${opts.customFontWeight || 0}|${cssKey}`;
      const groupHost = doc.querySelector?.('[data-agy-powertools-root="sidebar-running-group"]');
      const inSectionSlot = groupHost?.dataset?.agySidebarSectionSlot === 'true';
      const slotKey = groupHost ? (inSectionSlot ? 'section' : 'nav') : '';
      const values = { ...cachedGroupMetrics };
      if (lastGroupThemeKey && themeKey !== lastGroupThemeKey) {
        delete values['--pt-run-title-color'];
        delete values['--pt-run-head-color'];
      }
      if (lastGroupWeightKey && weightKey !== lastGroupWeightKey) {
        delete values['--pt-run-title-weight'];
        delete values['--pt-run-head-weight'];
      }
      if (lastGroupSlotKey && slotKey !== lastGroupSlotKey) {
        for (const name of RAIL_METRIC_VARS) delete values[name];
      }
      if (!opts.sidebarRunningGroupCompact) {
        for (const name of COMPACT_METRIC_VARS) delete values[name];
      }
      if (!inSectionSlot) delete values['--pt-run-slot-pad-x'];
      try {
        const transparent = color => !color || color === 'transparent' || color === 'rgba(0, 0, 0, 0)';
        const activeSelector = '[aria-current="page"],[aria-selected="true"],[data-active="true"],[data-selected="true"]';
        const conversationLink = 'a[href^="/c/"]';
        const excluded = '[data-agy-powertools-root],[data-testid="subagent-node"]';
        const rowSelector = '[data-testid="conversation-row-sidebar"]';
        const nativeRows = doc.querySelectorAll?.(`${rowSelector},.agy-sidebar-row`) || [];
        const isActiveRow = (row, href) => row.matches?.(activeSelector)
          || row.querySelector?.(activeSelector)
          || (activeId && (extractConversationIdFromHref(href) === activeId || row.getAttribute?.('data-cascade-id') === activeId));
        let sample = null;
        // A filled row can be selected or hovered. Prefer a transparent peer over its styling.
        for (const row of nativeRows) {
          if (row.closest?.(excluded)) continue;
          const link = row.matches?.(conversationLink) ? row : row.querySelector?.(conversationLink);
          if (!link && !row.matches?.(rowSelector)) continue;
          if (isActiveRow(row, link?.getAttribute?.('href'))) continue;
          const title = findSidebarTitleSpan(row);
          if (!title) continue;
          const rowStyle = getStyle(row);
          const candidate = { row, title, rowStyle };
          if (transparent(rowStyle.backgroundColor) && (!link || link === row || transparent(getStyle(link).backgroundColor))) {
            sample = candidate;
            break;
          }
          sample ||= candidate;
        }
        let sampledCompactPadEnd = false;
        if (sample) {
          const ts = getStyle(sample.title);
          const px = parseFloat(ts?.fontSize);
          if (Number.isFinite(px)) {
            if (px >= 11 && px <= 18) values['--pt-run-title-size'] = `${Math.round(px * 10) / 10}px`;
            else delete values['--pt-run-title-size'];
          }
          const fw = String(ts?.fontWeight || '').trim();
          if (fw) {
            if (/^(?:[1-9]00|normal|medium|semibold|bold)$/i.test(fw)) values['--pt-run-title-weight'] = fw;
            else delete values['--pt-run-title-weight'];
          }
          const lh = String(ts?.lineHeight || '').trim();
          if (lh) {
            if (lh !== 'normal' && lh !== '0px') values['--pt-run-title-lh'] = lh;
            else delete values['--pt-run-title-lh'];
          }
          const color = String(ts?.color || '').trim();
          if (color) {
            if (!transparent(color)) values['--pt-run-title-color'] = color;
            else delete values['--pt-run-title-color'];
          }
          if (opts.sidebarRunningGroupCompact) {
            const height = sample.row.getBoundingClientRect?.()?.height;
            if (height > 0) values['--pt-run-row-height'] = `${Math.max(28, Math.min(34, Math.round(height)))}px`;
            const rs = sample.rowStyle;
            if (rs.borderRadius) values['--pt-run-row-radius'] = rs.borderRadius;
            for (const [side, padding] of Object.entries({
              top: rs.paddingTop,
              bottom: rs.paddingBottom,
              start: rs.paddingInlineStart || rs.paddingLeft,
              end: rs.paddingInlineEnd || rs.paddingRight
            })) {
              const padPx = parseFloat(padding);
              if (!Number.isFinite(padPx)) continue;
              const block = side === 'top' || side === 'bottom';
              const max = block ? 8 : side === 'start' ? 32 : 20;
              if (padPx >= (block ? 0 : 4) && padPx <= max) {
                values[`--pt-run-compact-pad-${side}`] = `${padPx}px`;
                if (side === 'end') sampledCompactPadEnd = true;
              } else {
                delete values[`--pt-run-compact-pad-${side}`];
              }
            }
          }
        }
        const navAnchor = doc.querySelector?.('a[href="/customizations"]')
          || doc.querySelector?.('[data-testid="sidebar-navigation-items"] a[href]:not([href="/powertools"])')
          || sample?.row;
        const navStyle = navAnchor === sample?.row ? sample?.rowStyle : navAnchor && getStyle(navAnchor);
        const navPad = parseFloat(navStyle?.paddingInlineStart || navStyle?.paddingLeft);
        if (Number.isFinite(navPad)) {
          if (navPad >= 4 && navPad <= 20) values['--pt-run-pad-x'] = `${navPad}px`;
          else delete values['--pt-run-pad-x'];
        }
        const navRoot = doc.querySelector?.('[role="navigation"][aria-label="Sidebar"],[role="navigation"][data-agy-original-aria-label="Sidebar"],aside,[data-testid="sidebar"]')
          || doc.querySelector?.('[data-testid="sidebar-navigation-items"]')?.closest?.('[role="navigation"],.bg-sidebar,aside');
        const folder = '[data-project-label],[data-testid*="project-row"],[data-testid*="project-folder"],[data-icon^="folder"],svg.lucide-folder';
        const skipHeadingScope = `${excluded},[data-testid="sidebar-navigation-items"],${rowSelector},.agy-sidebar-row,${folder}`;
        let nativeHeadLabel = null;
        let nativeHeadWrap = null;
        // 1) Prefer exact native section headings (Projects / Conversations / Pinned) regardless of CSS class names.
        if (navRoot && typeof navRoot.querySelectorAll === 'function') {
          const sectionNodes = navRoot.querySelectorAll('span,button,h2,h3,[role="heading"],div');
          for (const el of sectionNodes) {
            if (el.closest?.(skipHeadingScope) || isIconOnlyEl(el)) continue;
            if (el.querySelector?.(`${rowSelector},.agy-sidebar-row,${folder}`)) continue;
            const orig = String(el.getAttribute?.('data-agy-orig') || '').trim();
            const txt = String(el.textContent || '').trim();
            if (!(orig && NATIVE_SECTION_HEADING_RE.test(orig)) && !(txt && txt.length <= 20 && NATIVE_SECTION_HEADING_RE.test(txt))) continue;
            // Pick the innermost text-bearing node so getBoundingClientRect().left equals the exact text left edge.
            const hasMatchingChild = [...(el.children || [])].some(ch => {
              const co = String(ch.getAttribute?.('data-agy-orig') || '').trim();
              const ct = String(ch.textContent || '').trim();
              return (co && NATIVE_SECTION_HEADING_RE.test(co)) || (ct && NATIVE_SECTION_HEADING_RE.test(ct));
            });
            if (hasMatchingChild) continue;
            const st = getStyle(el);
            const hpx = parseFloat(st?.fontSize);
            if (Number.isFinite(hpx) && (hpx < 10 || hpx > 14.5)) continue;
            nativeHeadLabel = el;
            nativeHeadWrap = el.closest?.('button[aria-expanded]') || el;
            break;
          }
        }
        // 2) Fallback: muted heading selector for other locales when data-agy-orig is absent.
        if (!nativeHeadLabel && navRoot && typeof navRoot.querySelectorAll === 'function') {
          const labels = navRoot.querySelectorAll(
            ':is(button[aria-expanded],h2,h3,[role="heading"]).text-muted-foreground,button[aria-expanded] .text-muted-foreground'
          );
          for (const label of labels) {
            if (label.closest?.(skipHeadingScope) || isIconOnlyEl(label) || !label.textContent?.trim()) continue;
            const heading = label.closest?.('button[aria-expanded]') || label;
            if (heading.querySelector?.(folder)) continue;
            nativeHeadLabel = label;
            nativeHeadWrap = heading;
            break;
          }
        }
        if (nativeHeadLabel) {
          const hs = getStyle(nativeHeadLabel);
          const hpx = parseFloat(hs?.fontSize);
          if (Number.isFinite(hpx)) {
            if (hpx >= 10 && hpx <= 14.5) values['--pt-run-head-size'] = `${Math.round(hpx * 10) / 10}px`;
            else delete values['--pt-run-head-size'];
          }
          const hfw = String(hs?.fontWeight || '').trim();
          if (hfw) {
            if (/^(?:[1-9]00|normal|medium|semibold|bold)$/i.test(hfw)) values['--pt-run-head-weight'] = hfw;
            else delete values['--pt-run-head-weight'];
          }
          const hlh = String(hs?.lineHeight || '').trim();
          if (hlh) {
            if (hlh !== 'normal' && hlh !== '0px') values['--pt-run-head-lh'] = hlh;
            else delete values['--pt-run-head-lh'];
          }
          let headOpacity = 1;
          const headingBoundary = nativeHeadWrap?.closest?.('h1,h2,h3,h4,[role="heading"]') || nativeHeadWrap;
          for (let cur = nativeHeadLabel, depth = 0; cur && depth < 6; cur = cur.parentElement, depth++) {
            const op = parseFloat(getStyle(cur)?.opacity);
            if (Number.isFinite(op) && op > 0 && op < 1) headOpacity *= op;
            if (cur === headingBoundary || cur === navRoot) break;
          }
          const hcolor = String(hs?.color || '').trim();
          if (hcolor) {
            if (!transparent(hcolor)) values['--pt-run-head-color'] = applyOpacityToColor(hcolor, headOpacity);
            else delete values['--pt-run-head-color'];
          }
          const wrapStyle = nativeHeadWrap === nativeHeadLabel ? hs : getStyle(nativeHeadWrap);
          const pad = parseFloat(wrapStyle?.paddingInlineStart || wrapStyle?.paddingLeft);
          if (Number.isFinite(pad)) {
            if (pad >= 4 && pad <= 20) values['--pt-run-head-pad-start'] = `${pad}px`;
            else delete values['--pt-run-head-pad-start'];
          }
        }
        // 3) Geometric rail alignment via live bounding rects (immune to differing parent container paddings).
        let slotPad = null;
        if (inSectionSlot) {
          const convList = doc.querySelector?.('[data-testid="conversation-list-sidebar"]');
          const convPad = parseFloat(convList && (getStyle(convList)?.paddingInlineStart || getStyle(convList)?.paddingLeft));
          if (convPad >= 0 && convPad <= 24) {
            slotPad = convPad;
            values['--pt-run-slot-pad-x'] = `${convPad}px`;
          }
        }
        const hostRect = groupHost?.getBoundingClientRect?.();
        if (hostRect && hostRect.width > 80) {
          const pillPadX = 8;
          const hostStyle = inSectionSlot ? getStyle(groupHost) : null;
          const hostPadStart = inSectionSlot ? (slotPad ?? (parseFloat(hostStyle?.paddingInlineStart || hostStyle?.paddingLeft) || 0)) : 0;
          const hostPadEnd = inSectionSlot ? (slotPad ?? (parseFloat(hostStyle?.paddingInlineEnd || hostStyle?.paddingRight) || 0)) : 0;
          const innerLeft = hostRect.left + hostPadStart;
          const innerRight = hostRect.right - hostPadEnd;
          const headRect = nativeHeadLabel?.getBoundingClientRect?.();
          const sampleTitleRect = sample?.title?.getBoundingClientRect?.();
          const sampleRowRect = sample?.row?.getBoundingClientRect?.();
          const hasHeadRect = Boolean(headRect && headRect.width > 0);
          const hasTitleRect = Boolean(sampleTitleRect && sampleTitleRect.width > 0);
          const leftTarget = hasHeadRect ? headRect.left : (hasTitleRect ? sampleTitleRect.left : null);
          if (leftTarget != null) {
            if (inSectionSlot) {
              const padStart = Math.max(0, Math.min(24, Math.round(leftTarget - innerLeft)));
              values['--pt-run-group-offset-start'] = '0px';
              values['--pt-run-head-pad-start'] = `${padStart}px`;
              if (opts.sidebarRunningGroupCompact) {
                const titleMatchesSectionRail = hasTitleRect && (!hasHeadRect || Math.abs(sampleTitleRect.left - headRect.left) <= 6);
                const compactLeft = titleMatchesSectionRail ? sampleTitleRect.left : leftTarget;
                values['--pt-run-compact-pad-start'] = `${Math.max(0, Math.min(24, Math.round(compactLeft - innerLeft)))}px`;
              }
            } else {
              const deltaStart = Math.round(leftTarget - hostRect.left);
              const offsetStart = Math.max(-16, Math.min(16, deltaStart - pillPadX));
              const headPadStart = Math.max(0, deltaStart - offsetStart);
              values['--pt-run-group-offset-start'] = `${offsetStart}px`;
              values['--pt-run-head-pad-start'] = `${headPadStart}px`;
              if (opts.sidebarRunningGroupCompact) {
                const titleMatchesSectionRail = hasTitleRect && (!hasHeadRect || Math.abs(sampleTitleRect.left - headRect.left) <= 6);
                const compactLeft = titleMatchesSectionRail ? sampleTitleRect.left : leftTarget;
                const compactPadStart = Math.max(0, Math.round(compactLeft - hostRect.left) - offsetStart);
                values['--pt-run-compact-pad-start'] = `${compactPadStart}px`;
              }
            }
          }
          // Measure right rail from the section header row's trailing action icon or inactive row's trailing element.
          let rightTarget = null;
          const headerRow = nativeHeadWrap?.closest?.('[data-testid="section-header"]')
            || (nativeHeadWrap?.parentElement?.matches?.('h1,h2,h3,h4,[role="heading"]') ? nativeHeadWrap.parentElement.parentElement : nativeHeadWrap?.parentElement);
          if (headerRow && typeof headerRow.querySelectorAll === 'function') {
            for (const btn of headerRow.querySelectorAll('button,[role="button"]')) {
              if (btn === nativeHeadWrap || btn.contains?.(nativeHeadLabel)) continue;
              const r = btn.getBoundingClientRect?.();
              if (r && r.width > 0 && r.right <= hostRect.right + 16 && (rightTarget == null || r.right > rightTarget)) {
                rightTarget = r.right;
              }
            }
          }
          if (rightTarget == null && sample?.row && typeof sample.row.querySelectorAll === 'function') {
            for (const child of sample.row.querySelectorAll('span,time,svg,div')) {
              if (child === sample.title || child.contains?.(sample.title)) continue;
              const r = child.getBoundingClientRect?.();
              if (r && r.width > 0 && r.width <= 48 && r.right <= hostRect.right + 16 && (rightTarget == null || r.right > rightTarget)) {
                rightTarget = r.right;
              }
            }
          }
          if (rightTarget == null && sampleRowRect && sampleRowRect.width > 80) {
            const padRight = parseFloat(sample.rowStyle?.paddingInlineEnd || sample.rowStyle?.paddingRight) || 0;
            rightTarget = sampleRowRect.right - padRight;
          }
          if (rightTarget != null) {
            if (inSectionSlot) {
              const padEnd = Math.max(0, Math.min(24, Math.round(innerRight - rightTarget)));
              values['--pt-run-group-offset-end'] = '0px';
              values['--pt-run-head-pad-end'] = `${padEnd}px`;
              if (opts.sidebarRunningGroupCompact && !sampledCompactPadEnd) {
                values['--pt-run-compact-pad-end'] = `${Math.max(0, Math.min(24, padEnd + 4))}px`;
              }
            } else {
              const deltaEnd = Math.round(hostRect.right - rightTarget);
              const offsetEnd = Math.max(-16, Math.min(16, deltaEnd - pillPadX));
              const padEnd = Math.max(0, deltaEnd - offsetEnd);
              values['--pt-run-group-offset-end'] = `${offsetEnd}px`;
              values['--pt-run-head-pad-end'] = `${padEnd}px`;
              if (opts.sidebarRunningGroupCompact) {
                values['--pt-run-compact-pad-end'] = `${padEnd}px`;
              }
            }
          }
        }
      } catch {
        return;
      }
      cachedGroupMetrics = values;
      lastGroupThemeKey = themeKey;
      lastGroupWeightKey = weightKey;
      lastGroupSlotKey = slotKey;
      const nextKey = GROUP_METRIC_VARS.map(name => values[name] || '').join('|');
      if (nextKey === lastGroupMetricKey) return;
      lastGroupMetricKey = nextKey;
      for (const name of GROUP_METRIC_VARS) {
        if (values[name]) doc.documentElement.style.setProperty(name, values[name]);
        else doc.documentElement.style.removeProperty?.(name);
      }
    }

    function mountBeam(layer) {
      if (!layer || layer.firstChild || typeof doc?.createElement !== 'function') return;
      const build = (wrapClass, innerClass) => {
        const wrap = doc.createElement('span');
        wrap.className = wrapClass;
        const fade = doc.createElement('span');
        fade.className = 'agy-sb-fade';
        const slide = doc.createElement('span');
        slide.className = 'agy-sb-slide';
        const inner = doc.createElement('span');
        inner.className = innerClass;
        for (const spotClass of ['agy-sb-p1', 'agy-sb-p2', 'agy-sb-p3']) {
          const spot = doc.createElement('span');
          spot.className = spotClass;
          inner.append(spot);
        }
        slide.append(inner);
        fade.append(slide);
        wrap.append(fade);
        return wrap;
      };
      layer.append(build('agy-sb-beam-glow', 'agy-sb-plume'));
      layer.append(build('agy-sb-beam-border', 'agy-sb-edge'));
    }

    function clearRowDecoration(row) {
      if (!row) return;
      if (row.dataset?.agySbRunning) delete row.dataset.agySbRunning;
      row.removeAttribute?.('data-agy-sb-running');
      if (row.dataset?.agySbState) delete row.dataset.agySbState;
      row.removeAttribute?.('data-agy-sb-state');
      const layers = row.querySelectorAll?.('[data-agy-powertools-root="sidebar-beam"]') || [];
      for (const layer of layers) layer.remove?.();
      const hidden = row.querySelectorAll?.('[data-agy-sb-native-spinner]') || [];
      for (const el of hidden) {
        if (el.dataset?.agySbNativeSpinner) delete el.dataset.agySbNativeSpinner;
        el.removeAttribute?.('data-agy-sb-native-spinner');
      }
    }

    function markNativeSpinners(row, hideSpinner, spinners = []) {
      if (!row) return;
      const ownsEl = el => {
        const nearest = el?.closest?.('.agy-sidebar-row,[data-testid="subagent-node"]');
        return !nearest || nearest === row;
      };
      if (hideSpinner) {
        const matchedSet = new Set(spinners);
        const prev = row.querySelectorAll?.('[data-agy-sb-native-spinner]') || [];
        for (const el of prev) {
          if (!matchedSet.has(el) && ownsEl(el)) {
            if (el.dataset?.agySbNativeSpinner) delete el.dataset.agySbNativeSpinner;
            el.removeAttribute?.('data-agy-sb-native-spinner');
          }
        }
        for (const spinner of spinners) {
          if (spinner.getAttribute?.('data-agy-sb-native-spinner') !== 'true') {
            if (spinner.dataset) spinner.dataset.agySbNativeSpinner = 'true';
            spinner.setAttribute?.('data-agy-sb-native-spinner', 'true');
          }
        }
      } else {
        const hidden = row.querySelectorAll?.('[data-agy-sb-native-spinner]') || [];
        for (const el of hidden) {
          if (!ownsEl(el)) continue;
          if (el.dataset?.agySbNativeSpinner) delete el.dataset.agySbNativeSpinner;
          el.removeAttribute?.('data-agy-sb-native-spinner');
        }
      }
    }

    function clearSubtaskDecoration(node) {
      if (!node) return;
      if (node.dataset?.agySbSubtaskActive) delete node.dataset.agySbSubtaskActive;
      node.removeAttribute?.('data-agy-sb-subtask-active');
      markNativeSpinners(node, false);
    }

    function applyRowDecoration(row, status, hideSpinner, spinners) {
      if (!row) return;
      if (row.dataset) {
        row.dataset.agySbRunning = 'true';
        row.dataset.agySbState = status || 'running';
      }
      row.setAttribute?.('data-agy-sb-running', 'true');
      row.setAttribute?.('data-agy-sb-state', status || 'running');
      let layer = row.querySelector?.('[data-agy-powertools-root="sidebar-beam"]') || null;
      if (!layer && typeof doc?.createElement === 'function') {
        layer = doc.createElement('span');
        layer.className = 'agy-sb-beam-layer';
        mountBeam(layer);
        layer.dataset.agyPowertoolsRoot = 'sidebar-beam';
        layer.setAttribute?.('aria-hidden', 'true');
        if (typeof row.insertBefore === 'function') row.insertBefore(layer, row.firstChild || null);
        else row.append?.(layer);
      }
      markNativeSpinners(row, hideSpinner, spinners);
    }

    function getActiveChildMap(runningItems, activeId) {
      const runningKey = (Array.isArray(runningItems) ? runningItems : []).map(item => (item?.id && item.id !== '__preview__' ? `${item.id}:${item.status}` : '')).filter(Boolean).join(',');
      const cacheKey = `${storeRevision}|${activeId || ''}|${runningKey}`;
      const cacheState = env.adapter?.sidebarCacheState?.('running');
      if (cacheState && activeChildMapSnapshot?.state === cacheState && activeChildMapSnapshot.key === cacheKey) {
        return activeChildMapSnapshot.map;
      }
      if (typeof env.adapter?.activeChildStatusMap === 'function') {
        try {
          const roots = [];
          if (activeId) roots.push(activeId);
          for (const item of (runningItems || [])) {
            if (item?.id && item.id !== '__preview__') roots.push(item.id);
          }
          const fastMap = env.adapter.activeChildStatusMap(roots, activeId);
          if (fastMap instanceof Map) {
            activeChildMapSnapshot = cacheState ? { state: cacheState, key: cacheKey, map: fastMap } : null;
            return fastMap;
          }
        } catch {}
      }
      const activeIds = new Map();
      const record = (id, status = 'running') => {
        const cid = String(id || '').trim();
        if (!cid) return;
        if (!activeIds.has(cid) || status === 'waiting') activeIds.set(cid, status);
      };
      if (typeof env.adapter?.runningConversationIds === 'function') {
        try {
          for (const id of (env.adapter.runningConversationIds() || [])) record(id, 'running');
        } catch {}
      }
      const inactiveSubIds = new Set();
      const checkedRoots = new Set();
      const inspectSubagents = rootId => {
        const rid = String(rootId || '').trim();
        if (!rid || checkedRoots.has(rid) || typeof env.adapter?.subagents !== 'function') return;
        checkedRoots.add(rid);
        try {
          for (const sub of (env.adapter.subagents(rid) || [])) {
            if (!sub?.id) continue;
            if (sub.status === 'running' || sub.status === 'stopping' || sub.status === 'waiting') {
              record(sub.id, sub.status);
            } else {
              inactiveSubIds.add(sub.id);
            }
          }
        } catch {}
      };
      if (typeof env.adapter?.subagents === 'function') {
        const roots = new Set();
        if (activeId) roots.add(activeId);
        for (const item of runningItems) {
          if (item?.id && item.id !== '__preview__') roots.add(item.id);
        }
        for (const rootId of roots) inspectSubagents(rootId);
      }
      if (activeId && typeof env.adapter?.executionState === 'function') {
        try {
          const activeSubs = env.adapter.executionState(activeId)?.activeSubagents;
          if (Array.isArray(activeSubs)) {
            for (const entry of activeSubs) {
              const id = typeof entry === 'string' ? entry : (entry?.id || entry?.conversationId || entry?.cascadeId || '');
              if (id) record(id, 'running');
            }
          }
        } catch {}
      }
      try {
        const summaries = env.adapter?.store?.()?.getState?.()?.trajectorySummaries?.summaries;
        if (summaries && typeof summaries === 'object') {
          const isTerminal = r => r === 2 || [1, 3, 6, 11].includes(r);
          const parentIdOf = item => {
            if (!item || typeof item !== 'object') return '';
            const meta = item.trajectoryMetadata || {};
            return String(
              meta.parentConversationId
              || item.parentConversationId
              || meta.parentCascadeId
              || item.parentCascadeId
              || item.parentId
              || meta.parentId
              || item.parentTrajectoryId
              || meta.parentTrajectoryId
              || item.baseTrajectoryIdentifier?.identifier?.value
              || meta.baseTrajectoryIdentifier?.identifier?.value
              || ''
            ).trim();
          };
          const resolveRootId = (cid, entry) => {
            const visited = new Set([cid]);
            let curId = cid;
            let cur = entry;
            for (let depth = 0; depth < 8 && cur; depth++) {
              const meta = cur.trajectoryMetadata || {};
              const explicitRoot = String(meta.rootConversationId || cur.rootConversationId || '').trim();
              if (explicitRoot && explicitRoot !== curId) return explicitRoot;
              const parentId = parentIdOf(cur);
              if (!parentId || parentId === curId || visited.has(parentId)) {
                return curId === cid ? '' : curId;
              }
              visited.add(parentId);
              curId = parentId;
              cur = summaries[parentId];
            }
            return curId === cid ? '' : curId;
          };
          const isChildEntry = (cid, entry) => {
            const meta = entry?.trajectoryMetadata || {};
            const root = meta.rootConversationId || entry.rootConversationId;
            return Boolean(
              meta.parentConversationId
              || entry.parentConversationId
              || meta.parentCascadeId
              || entry.parentCascadeId
              || entry.baseTrajectoryIdentifier?.identifier?.value
              || meta.baseTrajectoryIdentifier?.identifier?.value
              || Number(entry.nestingDepth || meta.nestingDepth || 0) > 0
              || entry.trajectoryType === 22
              || meta.trajectoryType === 22
              || entry.isSideQuestion
              || meta.isSideQuestion
              || (root && root !== cid)
            );
          };
          for (const [cid, entry] of Object.entries(summaries)) {
            // Top-level running state comes from runningConversations / runningConversationIds;
            // only fall back to raw summaries for child subagents not already ruled inactive.
            if (!entry || entry.killed || !isChildEntry(cid, entry) || inactiveSubIds.has(cid)) continue;
            const st = Number(entry.status || 0);
            const waiting = Array.isArray(entry.waitingSteps) && entry.waitingSteps.length > 0;
            const term = entry.latestExecutorTerminationReason ?? entry.terminationReason;
            if (waiting) record(cid, 'waiting');
            else if (st === 3) record(cid, 'stopping');
            else if (st === 2 || st === 4) {
              record(cid, 'running');
            } else if (st === 1 && !isTerminal(term) && Boolean(entry.notFullyIdle)) {
              // Lazily consult adapter.subagents() for unchecked background roots so pruned
              // zombie subagents under finished background conversations are not resurrected.
              const candidateRoot = resolveRootId(cid, entry);
              if (candidateRoot && !checkedRoots.has(candidateRoot)) inspectSubagents(candidateRoot);
              if (inactiveSubIds.has(cid)) continue;
              record(cid, 'running');
            }
          }
        }
      } catch {}
      activeChildMapSnapshot = cacheState ? { state: cacheState, key: cacheKey, map: activeIds } : null;
      return activeIds;
    }

    const titlePrefixAttribute = 'data-agy-sidebar-title-prefix';
    const pinnedProjectAttribute = 'data-agy-pinned-project';
    const NATIVE_PROJECT_GROUP_MODES = new Set(['project', 'repo', 'location']);
    const RELATIVE_TIME_RE = /^(?:(?:<\s*|vor\s+|il y a\s+|hace\s+|há\s+)?\d+\s*(?:s|secs?|seconds?|m|mins?|minutes?|h|hrs?|hours?|d|days?|w|wks?|weeks?|mos?|months?|y|yrs?|years?|秒|分钟?|分鐘|小时|小時|天|日|周|週|个月|個月|年|時間|週間|(?:か|ヶ|カ|箇)月|초|분|시간|일|주|개월|년|sek\.?|sekunden?|min\.?|minuten?|std\.?|stunden?|tage?n?|wo\.?|wochen?|mon\.?|monate?n?|jahre?n?|secondes?|heures?|j|jours?|sem\.?|semaines?|mois|ans?|années?|seg\.?|segundos?|minutos?|horas?|días?|dias?|mes(?:es)?|mês|años?|anos?|с|сек\.?|секунд[уы]?|мин\.?|минут[уы]?|ч|час(?:а|ов)?|д|дн\.?|день|дня|дней|нед\.?|недел[юиь]|мес\.?|месяц(?:а|ев)?|г\.?|года?|лет|giây|phút|giờ|ngày|tuần|tháng|năm|sn\.?|saniye|dk\.?|dakika|sa\.?|saat|gün|hf\.?|hafta|ay|yıl|วินาที|นาที|ชั่วโมง|ชม\.?|วัน|สัปดาห์|เดือน|ปี)(?:\s+(?:ago|atrás|назад|trước|önce)|\s*(?:前|전|ที่แล้ว|ก่อน))?|just now|now|today|yesterday|刚刚|刚才|现在|今天|昨天|剛剛|剛才|現在|たった今|今|今日|昨日|방금(?:\s*전)?|지금|오늘|어제|gerade eben|soeben|jetzt|heute|gestern|à l['’]instant|maintenant|aujourd['’]hui|hier|ahora mismo|justo ahora|ahora|hoy|ayer|только что|сейчас|сегодня|вчера|vừa xong|bây giờ|hôm nay|hôm qua|agora mesmo|agora|hoje|ontem|az önce|şimdi|bugün|dün|เมื่อสักครู่|ตอนนี้|วันนี้|เมื่อวาน)$/i;
    const MAX_TITLE_PREFIX_PROJECT_LEN = 16;
    const MAX_PINNED_PROJECT_LEN = 20;
    let prefixedTitles = new Set();
    let pinnedProjectEls = new Set();
    let pinnedProjectsAttached = false;
    function elementHasClass(el, name) {
      if (!el || !name) return false;
      if (el.classList?.contains?.(name)) return true;
      const cls = typeof el.className === 'string' ? el.className : '';
      return Boolean(cls && cls.split(/\s+/).includes(name));
    }
    function isIconOnlyEl(el) {
      if (!el) return false;
      const tag = String(el.tagName || '').toUpperCase();
      if (tag === 'SVG' || tag === 'PATH' || tag === 'CIRCLE' || tag === 'RECT' || tag === 'G' || tag === 'DEFS') return true;
      const cls = typeof el.className === 'string' ? el.className : '';
      return Boolean(cls && /\b(?:google-symbols|codicon|material-symbols[\w-]*)\b/.test(cls));
    }
    function hasSubtitleText(el) {
      if (!el || isIconOnlyEl(el)) return false;
      if (el.childNodes && el.childNodes.length) {
        for (const child of el.childNodes) {
          if (child.nodeType === 3) {
            if (String(child.nodeValue || '').trim()) return true;
          } else if (child.nodeType === 1 && hasSubtitleText(child)) {
            return true;
          }
        }
        return false;
      }
      if (String(el.textContent || '').trim()) return true;
      if (el.children && el.children.length) {
        for (const child of el.children) {
          if (hasSubtitleText(child)) return true;
        }
      }
      return false;
    }
    function isRowInProjectGroup(row) {
      if (!row) return false;
      let inProjectGroup = elementHasClass(row, 'pl-[30px]');
      if (typeof env.adapter?.fiber === 'function') {
        try {
          let rowFiber = env.adapter.fiber(row);
          if (rowFiber?.alternate) {
            // The DOM's fiber pointer can still refer to the previous render.
            const propsKey = Object.keys(row).find(key => key.startsWith('__reactProps$'));
            const committedProps = propsKey && row[propsKey];
            if (committedProps && committedProps !== rowFiber.memoizedProps && committedProps === rowFiber.alternate.memoizedProps) {
              rowFiber = rowFiber.alternate;
            }
          }
          const cascadeId = row.getAttribute?.('data-cascade-id');
          for (let cur = rowFiber, depth = 0; cur && depth <= 16; depth++, cur = cur.return) {
            const props = cur.memoizedProps;
            const rowGroupBy = props?.subtitleContext?.groupBy;
            // The 2.39 row component sits above the native menu and hover-card wrappers.
            if (props?.cascadeId === cascadeId && typeof props?.isIndented === 'boolean' && typeof rowGroupBy === 'string') {
              inProjectGroup = props.isIndented && NATIVE_PROJECT_GROUP_MODES.has(rowGroupBy);
              break;
            }
            if (depth <= 6 && NATIVE_PROJECT_GROUP_MODES.has(props?.groupBy)) inProjectGroup = true;
          }
        } catch {}
      }
      return inProjectGroup;
    }
    function rowShowsNativeProjectContext(row) {
      if (!row) return false;
      if (isRowInProjectGroup(row)) return true;
      const mutedEls = typeof row.querySelectorAll === 'function'
        ? (row.querySelectorAll('.text-muted-foreground') || [])
        : (typeof row.querySelector === 'function' ? [row.querySelector('.text-muted-foreground')].filter(Boolean) : []);
      for (const el of mutedEls) {
        if (!el || el === row) continue;
        if (isInteractiveEl(el, row)) continue;
        const excluded = el.closest?.('[data-agy-powertools-root],[data-testid="subagent-node"]');
        if (excluded && excluded !== row && (!row.contains || row.contains(excluded))) continue;
        if (hasSubtitleText(el)) return true;
      }
      return false;
    }
    function clampProjectName(name, maxLen) {
      const trimmed = String(name || '').trim();
      if (!trimmed) return '';
      const chars = Array.from(trimmed);
      if (chars.length <= maxLen) return trimmed;
      return `${chars.slice(0, maxLen).join('').trimEnd()}\u2026`;
    }
    function clampPrefixProject(name) {
      return clampProjectName(name, MAX_TITLE_PREFIX_PROJECT_LEN);
    }
    function clampPinnedProject(name) {
      return clampProjectName(name, MAX_PINNED_PROJECT_LEN);
    }
    function formatTitlePrefix(entry, row) {
      if (!entry) return '';
      if (typeof entry === 'string') return entry;
      const date = String(entry.date || '').trim();
      if (!date) return '';
      if (rowShowsNativeProjectContext(row)) return date;
      const project = clampPrefixProject(entry.project);
      return project ? `${date} ${project}` : date;
    }
    function isInsideMutedSubtitle(el, row) {
      if (!el) return false;
      for (let cur = el; cur && cur !== row; cur = cur.parentElement) {
        const cls = typeof cur.className === 'string' ? cur.className : '';
        if (cls && cls.split(/\s+/).includes('text-muted-foreground')) return true;
        if (cur.classList?.contains?.('text-muted-foreground')) return true;
      }
      if (typeof el.closest === 'function') {
        const muted = el.closest('.text-muted-foreground');
        if (muted && muted !== row && (!row?.contains || row.contains(muted))) return true;
      }
      return false;
    }
    function findSidebarTitleSpan(row) {
      if (!row) return null;
      if (row.querySelector?.('[data-testid="inline-edit-input"]')) return null;
      const isEligible = span => {
        if (!span) return false;
        if (isInsideMutedSubtitle(span, row)) return false;
        const excluded = span.closest?.('[data-agy-powertools-root],[data-testid="subagent-node"]');
        if (excluded && excluded !== row && (!row.contains || row.contains(excluded))) return false;
        return true;
      };
      if (typeof row.querySelectorAll === 'function') {
        const spans = row.querySelectorAll('span.truncate') || [];
        for (const span of spans) {
          if (isEligible(span)) return span;
        }
        return null;
      }
      const span = row.querySelector?.('span.truncate') || null;
      return isEligible(span) ? span : null;
    }
    function clearTitlePrefixes() {
      for (const title of prefixedTitles) title.removeAttribute?.(titlePrefixAttribute);
      prefixedTitles.clear();
      const stale = doc.querySelectorAll?.(`[${titlePrefixAttribute}]`) || [];
      for (const title of stale) title.removeAttribute?.(titlePrefixAttribute);
    }
    function syncTitlePrefixes(enabled) {
      if (!enabled) {
        clearTitlePrefixes();
        return;
      }
      const rows = doc.querySelectorAll?.('[data-testid="conversation-row-sidebar"][data-cascade-id]') || [];
      const visible = new Map();
      for (const row of rows) {
        const id = row.getAttribute?.('data-cascade-id');
        const title = findSidebarTitleSpan(row);
        if (id && title) visible.set(title, { id, row });
      }
      const ids = [...visible.values()].map(item => item.id);
      const prefixes = env.adapter?.sidebarTitlePrefixes?.(ids);
      const next = new Set();
      for (const [title, item] of visible) {
        const prefix = formatTitlePrefix(prefixes?.get(item.id), item.row);
        if (!prefix) continue;
        if (title.getAttribute?.(titlePrefixAttribute) !== prefix) title.setAttribute?.(titlePrefixAttribute, prefix);
        next.add(title);
      }
      for (const title of prefixedTitles) if (!next.has(title)) title.removeAttribute?.(titlePrefixAttribute);
      const stale = doc.querySelectorAll?.(`[${titlePrefixAttribute}]`) || [];
      for (const title of stale) if (!next.has(title)) title.removeAttribute?.(titlePrefixAttribute);
      prefixedTitles = next;
    }
    function isIconOrVisualOnlyEl(el) {
      if (!el) return false;
      if (isIconOnlyEl(el)) return true;
      if (hasSubtitleText(el)) return false;
      return Boolean(typeof el.querySelector === 'function' && el.querySelector('svg,.google-symbols,.codicon,[class*="material-symbols"]'));
    }
    function hasLeadingIcon(el) {
      if (!el) return false;
      if (el.childNodes && el.childNodes.length) {
        for (const child of el.childNodes) {
          if (child.nodeType === 3) {
            if (String(child.nodeValue || '').trim()) return false;
          } else if (child.nodeType === 1) {
            return isIconOrVisualOnlyEl(child);
          }
        }
      }
      const firstEl = el.children?.[0];
      return Boolean(firstEl && isIconOrVisualOnlyEl(firstEl));
    }
    function findPinnedHostSubtitle(row, titleSpan) {
      if (!row || !titleSpan) return null;
      const mutedEls = typeof row.querySelectorAll === 'function'
        ? (row.querySelectorAll('.text-muted-foreground') || [])
        : (typeof row.querySelector === 'function' ? [row.querySelector('.text-muted-foreground')].filter(Boolean) : []);
      const titleRect = typeof titleSpan.getBoundingClientRect === 'function' ? titleSpan.getBoundingClientRect() : null;
      const hasTitleRect = Boolean(titleRect && titleRect.height > 0 && titleRect.width > 0);
      for (const el of mutedEls) {
        if (!el || el === row || el === titleSpan) continue;
        if (el.contains?.(titleSpan)) continue;
        if (isInteractiveEl(el, row) || isIconOrVisualOnlyEl(el)) continue;
        const excluded = el.closest?.('[data-agy-powertools-root],[data-testid="subagent-node"],.agy-row-actions');
        if (excluded && excluded !== row && (!row.contains || row.contains(excluded))) continue;
        if (!hasSubtitleText(el)) continue;
        const elRect = typeof el.getBoundingClientRect === 'function' ? el.getBoundingClientRect() : null;
        if (hasTitleRect && elRect && elRect.height > 0 && elRect.top < titleRect.bottom - 2) continue;
        const text = String(el.textContent || '').trim();
        if (!text || RELATIVE_TIME_RE.test(text)) continue;
        let leaf = el;
        while (leaf?.children?.length) {
          const nonIconChildren = [...leaf.children].filter(child => !isIconOrVisualOnlyEl(child));
          if (nonIconChildren.length === 1) {
            const only = nonIconChildren[0];
            if (String(only.textContent || '').trim() !== text) break;
            leaf = only;
            continue;
          }
          if (hasLeadingIcon(leaf)) {
            const firstTextChild = nonIconChildren.find(child => hasSubtitleText(child));
            if (firstTextChild) {
              leaf = firstTextChild;
              continue;
            }
          }
          break;
        }
        if (hasLeadingIcon(leaf)) continue;
        return leaf;
      }
      return null;
    }
    function subtitleAlreadyShowsProject(el, project) {
      const text = String(el?.textContent || '').trim();
      if (!text || !project) return false;
      return text === project
        || text.startsWith(`${project} `)
        || text.startsWith(`${project}/`)
        || text.startsWith(`${project}\u00b7`)
        || text.startsWith(`${project} \u00b7`);
    }
    function clearPinnedProjects() {
      if (pinnedProjectEls.size === 0 && !pinnedProjectsAttached) return;
      for (const el of pinnedProjectEls) el.removeAttribute?.(pinnedProjectAttribute);
      pinnedProjectEls.clear();
      const stale = doc.querySelectorAll?.(`[${pinnedProjectAttribute}]`) || [];
      for (const el of stale) el.removeAttribute?.(pinnedProjectAttribute);
      pinnedProjectsAttached = false;
    }
    function syncPinnedProjects(enabled) {
      if (!enabled) {
        clearPinnedProjects();
        return;
      }
      const rows = doc.querySelectorAll?.('[data-testid="conversation-row-sidebar"][data-cascade-id]') || [];
      const candidates = [];
      for (const row of rows) {
        if (isRowInProjectGroup(row)) continue;
        const id = row.getAttribute?.('data-cascade-id');
        if (id) candidates.push({ id, row });
      }
      const infoMap = candidates.length
        ? env.adapter?.sidebarPinnedProjects?.(candidates.map(item => item.id))
        : null;
      const resolved = [];
      for (const item of candidates) {
        const info = infoMap?.get(item.id);
        if (!info?.pinned || !info.project) continue;
        const titleSpan = findSidebarTitleSpan(item.row);
        const subtitleEl = findPinnedHostSubtitle(item.row, titleSpan);
        if (!subtitleEl) continue;
        if (subtitleAlreadyShowsProject(subtitleEl, info.project)) continue;
        const label = clampPinnedProject(info.project);
        if (label) resolved.push({ subtitleEl, label });
      }
      const next = new Set();
      for (const { subtitleEl, label } of resolved) {
        if (subtitleEl.getAttribute?.(pinnedProjectAttribute) !== label) {
          subtitleEl.setAttribute?.(pinnedProjectAttribute, label);
        }
        next.add(subtitleEl);
      }
      if (next.size > 0) pinnedProjectsAttached = true;
      for (const el of pinnedProjectEls) if (!next.has(el)) el.removeAttribute?.(pinnedProjectAttribute);
      if (pinnedProjectsAttached) {
        const stale = doc.querySelectorAll?.(`[${pinnedProjectAttribute}]`) || [];
        for (const el of stale) if (!next.has(el)) el.removeAttribute?.(pinnedProjectAttribute);
        if (next.size === 0) pinnedProjectsAttached = false;
      }
      pinnedProjectEls = next;
    }

    let extBadgesAttached = false;
    function ensureStyleSheet() {
      if (!style && doc?.createElement) {
        style = doc.createElement('style');
        style.dataset.agySidebarMonitorStyle = '';
        style.textContent = buildStylesheet();
        doc.head?.append?.(style);
      }
    }
    function collectSidebarRows() {
      if (typeof doc?.querySelectorAll !== 'function') return [];
      const set = new Set(doc.querySelectorAll('.agy-sidebar-row') || []);
      for (const el of (doc.querySelectorAll('[data-testid="conversation-row-sidebar"]') || [])) {
        set.add(el);
      }
      return [...set];
    }
    function sidebarRowConversationId(row) {
      if (!row) return '';
      const href = row.querySelector?.('a[href^="/c/"]')?.getAttribute?.('href') || '';
      return extractConversationIdFromHref(href)
        || String(row.getAttribute?.('data-cascade-id') || row.dataset?.cascadeId || '').trim();
    }
    function createExternalBadgeIcon() {
      if (typeof doc?.createElementNS !== 'function') return null;
      const ns = 'http://www.w3.org/2000/svg';
      const svg = doc.createElementNS(ns, 'svg');
      svg.setAttribute?.('class', 'agy-sb-ext-icon');
      svg.setAttribute?.('width', '10');
      svg.setAttribute?.('height', '10');
      svg.setAttribute?.('viewBox', '0 0 16 16');
      svg.setAttribute?.('fill', 'none');
      svg.setAttribute?.('stroke', 'currentColor');
      svg.setAttribute?.('stroke-width', '1.6');
      svg.setAttribute?.('stroke-linecap', 'round');
      svg.setAttribute?.('stroke-linejoin', 'round');
      svg.setAttribute?.('aria-hidden', 'true');
      const outer = doc.createElementNS(ns, 'rect');
      outer.setAttribute?.('x', '2');
      outer.setAttribute?.('y', '2');
      outer.setAttribute?.('width', '12');
      outer.setAttribute?.('height', '12');
      outer.setAttribute?.('rx', '3');
      const dot = doc.createElementNS(ns, 'circle');
      dot.setAttribute?.('cx', '8');
      dot.setAttribute?.('cy', '8');
      dot.setAttribute?.('r', '2');
      dot.setAttribute?.('fill', 'currentColor');
      dot.setAttribute?.('stroke', 'none');
      svg.append?.(outer);
      svg.append?.(dot);
      return svg;
    }
    function formatExternalBadgeTip(info) {
      if (!info) return '';
      const base = info.waitingCount > 0
        ? uiText('外部子智能体等待回复', 'External subagent waiting for reply')
        : uiText('外部子智能体后台运行中', 'External subagents running in background');
      const names = [];
      for (const w of info.workers || []) {
        const label = w.role || w.model || w.backend;
        if (label && !names.includes(label)) names.push(label);
        if (names.length >= 2) break;
      }
      const countLabel = info.count > 1 ? ` (${info.count})` : '';
      const suffix = (info.workers?.length || 0) > names.length ? ` +${info.workers.length - names.length}` : '';
      return names.length ? `${base}${countLabel}: ${names.join(', ')}${suffix}` : `${base}${countLabel}`;
    }
    function isDirectChild(parent, node) {
      if (!parent || !node) return false;
      if ('parentNode' in node) return node.parentNode === parent;
      return node.parentElement === parent;
    }
    function findExternalBadgeInsertBefore(row) {
      const kids = row?.children ? [...row.children] : [];
      for (const child of kids) {
        if (!child || !isDirectChild(row, child)) continue;
        if (child.dataset?.agyPowertoolsRoot || child.getAttribute?.('data-agy-powertools-root')) continue;
        if (child.tagName === 'A' || child.getAttribute?.('href') || child.querySelector?.('a[href^="/c/"]')) continue;
        if (child.tagName === 'BUTTON' || child.getAttribute?.('role') === 'button' || child.querySelector?.('button,[role="button"]')) {
          return child;
        }
      }
      return null;
    }
    function insertExternalBadge(row, badge) {
      if (!row || !badge) return;
      const before = typeof row.insertBefore === 'function' ? findExternalBadgeInsertBefore(row) : null;
      if (before && before !== badge && isDirectChild(row, before)) {
        if (isDirectChild(row, badge) && badge.nextSibling === before) return;
        try {
          row.insertBefore(badge, before);
          return;
        } catch {}
      }
      if (isDirectChild(row, badge)) return;
      try {
        if (typeof row.append === 'function') row.append(badge);
        else row.appendChild?.(badge);
      } catch {}
    }
    function clearExternalRowBadge(row) {
      if (!row) return;
      if (row.dataset?.agySbExtRunning) delete row.dataset.agySbExtRunning;
      row.removeAttribute?.('data-agy-sb-ext-running');
      if (row.dataset?.agySbExtCount) delete row.dataset.agySbExtCount;
      row.removeAttribute?.('data-agy-sb-ext-count');
      if (row.dataset?.agySbExtWaiting) delete row.dataset.agySbExtWaiting;
      row.removeAttribute?.('data-agy-sb-ext-waiting');
      const badges = row.querySelectorAll?.('[data-agy-powertools-root="sidebar-ext-badge"]') || [];
      for (const badge of badges) badge.remove?.();
    }
    function applyExternalRowBadge(row, info) {
      if (!row || row.isConnected === false || !info || typeof doc?.createElement !== 'function') return;
      const tone = info.waitingCount > 0 ? 'waiting' : 'running';
      const tip = formatExternalBadgeTip(info);
      if (row.dataset) {
        row.dataset.agySbExtRunning = 'true';
        row.dataset.agySbExtCount = String(info.count);
        if (info.waitingCount > 0) row.dataset.agySbExtWaiting = 'true';
        else if (row.dataset.agySbExtWaiting) delete row.dataset.agySbExtWaiting;
      }
      row.setAttribute?.('data-agy-sb-ext-running', 'true');
      row.setAttribute?.('data-agy-sb-ext-count', String(info.count));
      if (info.waitingCount > 0) row.setAttribute?.('data-agy-sb-ext-waiting', 'true');
      else row.removeAttribute?.('data-agy-sb-ext-waiting');

      const existing = [...(row.querySelectorAll?.('[data-agy-powertools-root="sidebar-ext-badge"]') || [])];
      let badge = existing.find(node => isDirectChild(row, node)) || existing[0] || null;
      for (const extra of existing) {
        if (extra && extra !== badge) extra.remove?.();
      }
      const sig = `${info.count}|${tone}|${tip}`;
      if (!badge) {
        badge = doc.createElement('span');
        badge.className = 'agy-sb-ext-badge';
        if (badge.dataset) badge.dataset.agyPowertoolsRoot = 'sidebar-ext-badge';
        badge.setAttribute?.('data-agy-powertools-root', 'sidebar-ext-badge');
        badge.setAttribute?.('data-testid', 'agy-sidebar-ext-badge');
      }
      insertExternalBadge(row, badge);
      if (badge.getAttribute?.('data-agy-sb-ext-sig') === sig) return;
      badge.setAttribute?.('data-agy-sb-ext-sig', sig);
      badge.setAttribute?.('data-tone', tone);
      badge.setAttribute?.('data-count', String(info.count));
      badge.setAttribute?.('aria-label', tip);
      badge.setAttribute?.('data-pt-tip', tip);
      badge.setAttribute?.('data-pt-tip-place', 'right');
      let guard = 0;
      while (badge.firstChild && guard++ < 64) {
        const child = badge.firstChild;
        if (typeof child.remove === 'function') child.remove();
        else if (typeof badge.removeChild === 'function') badge.removeChild(child);
        else break;
        if (badge.firstChild === child) break;
      }
      badge.textContent = '';
      const icon = createExternalBadgeIcon();
      if (icon) badge.append?.(icon);
      if (info.count > 1 || !icon) {
        const countEl = doc.createElement('span');
        countEl.className = 'agy-sb-ext-count';
        countEl.textContent = String(info.count);
        badge.append?.(countEl);
      }
    }
    function syncExternalRowBadges(rows, extMap, enabled, forceClear = false) {
      if (!enabled || !extMap || extMap.size === 0) {
        if (!extBadgesAttached && !forceClear) return;
        for (const row of rows) {
          if (
            row?.dataset?.agySbExtRunning
            || row?.getAttribute?.('data-agy-sb-ext-running')
            || row?.querySelector?.('[data-agy-powertools-root="sidebar-ext-badge"]')
          ) {
            clearExternalRowBadge(row);
          }
        }
        const tagged = doc?.querySelectorAll?.('[data-agy-sb-ext-running]') || [];
        for (const row of tagged) clearExternalRowBadge(row);
        const stale = doc?.querySelectorAll?.('[data-agy-powertools-root="sidebar-ext-badge"]') || [];
        for (const badge of stale) badge.remove?.();
        extBadgesAttached = false;
        return;
      }
      let anyAttached = false;
      const seenRows = new Set();
      for (const row of rows) {
        if (!row) continue;
        seenRows.add(row);
        const cid = sidebarRowConversationId(row);
        const info = cid ? extMap.get(cid) : null;
        if (info && info.count > 0) {
          applyExternalRowBadge(row, info);
          anyAttached = true;
        } else if (
          row?.dataset?.agySbExtRunning
          || row?.getAttribute?.('data-agy-sb-ext-running')
          || row?.querySelector?.('[data-agy-powertools-root="sidebar-ext-badge"]')
        ) {
          clearExternalRowBadge(row);
        }
      }
      const tagged = doc?.querySelectorAll?.('[data-agy-sb-ext-running]') || [];
      for (const row of tagged) {
        if (!seenRows.has(row)) clearExternalRowBadge(row);
      }
      extBadgesAttached = anyAttached;
    }

    let monitorActive = false;
    function sync(force = false) {
      if (disposed || !doc) return;
      if (force) storeRevision++;
      const settings = env.options?.() || {};
      const titleContextOn = Boolean(settings.enabled && settings.sidebarTitleContext);
      const pinnedProjectOn = Boolean(settings.enabled && settings.sidebarPinnedProject);
      const extOn = Boolean(settings.enabled && settings.externalSubagents);
      const extMap = extOn
        ? indexActiveExternalWorkers(typeof env.externalWorkers === 'function' ? env.externalWorkers() : null)
        : new Map();
      const hasExtBadges = extMap.size > 0;
      syncTitlePrefixes(titleContextOn);
      syncPinnedProjects(pinnedProjectOn);
      const active = Boolean(settings.enabled && (settings.sidebarRunningBeam || settings.sidebarRunningGroup));
      const needsStore = Boolean(active || titleContextOn || pinnedProjectOn);
      if (needsStore) {
        ensureStoreSubscription();
      } else {
        storeUnsub?.(); storeUnsub = null;
        clearTimeout(storeTimer); storeTimer = null;
      }
      const needsExtSync = Boolean(hasExtBadges || extBadgesAttached);
      const allSidebarRows = needsExtSync || active || monitorActive ? collectSidebarRows() : [];
      if (needsExtSync) {
        syncExternalRowBadges(allSidebarRows, extMap, extOn);
      }
      if (!active && !monitorActive) {
        if (hasExtBadges) ensureStyleSheet();
        else { style?.remove?.(); style = null; }
        return;
      }
      monitorActive = active;
      if (active) {
        ensureStyleSheet();
        ensureStoreSubscription();
        ensureNativeRowHoverListeners();
      } else {
        if (hasExtBadges) ensureStyleSheet();
        else { style?.remove?.(); style = null; }
        if (!needsStore) {
          storeUnsub?.(); storeUnsub = null;
          clearTimeout(storeTimer); storeTimer = null;
        }
        activeResizeCleanup?.();
        nativeRowHoverCleanup?.();
        hideHoverCard(false);
        clearRetentionState();
      }
      const opts = env.options?.() || {};
      const enabled = Boolean(opts.enabled);
      const beamOn = Boolean(enabled && opts.sidebarRunningBeam);
      const hideSpinner = Boolean(beamOn && opts.sidebarHideNativeSpinner);
      const previewOn = Boolean(enabled && env.sidebarBeamPreview?.());
      const items = active ? getRunningItems(extMap) : [];
      const groupItems = active ? getGroupItems(items) : [];
      const runningMap = new Map();
      for (const item of items) {
        if (item?.id && item.id !== '__preview__') runningMap.set(item.id, item);
      }
      const rows = typeof doc.querySelectorAll === 'function' ? [...doc.querySelectorAll('.agy-sidebar-row')] : [];
      const subagentNodes = typeof doc.querySelectorAll === 'function' ? [...doc.querySelectorAll('[data-testid="subagent-node"]')] : [];
      const activeId = env.currentId?.() || '';
      const activeChildMap = active && (beamOn || hideSpinner) ? getActiveChildMap(items, activeId) : new Map();
      const effPalette = resolveEffectivePalette(opts);
      const effStyle = resolveEffectiveStyle(opts);
      const effSpeed = beamOn ? Math.max(0.25, Math.min(2, (Number(opts.sidebarRunningBeamSpeed) || 100) / 100)) : '';
      const effQuotaTone = beamOn && effPalette === 'quota' ? String(env.quotaTone?.() || '') : '';
      const sig = [
        enabled ? 1 : 0,
        beamOn ? 1 : 0,
        hideSpinner ? 1 : 0,
        opts.sidebarRunningGroup ? 1 : 0,
        opts.sidebarRunningGroupKeepUnread ? 1 : 0,
        opts.sidebarRunningGroupKeepRead ? 1 : 0,
        opts.sidebarRunningGroupCompact ? 1 : 0,
        effPalette,
        effStyle,
        effSpeed,
        effQuotaTone,
        opts.language || 'zh-CN',
        previewOn ? 1 : 0,
        activeId,
        rows.length,
        externalWorkersMapSig(extMap),
        JSON.stringify(groupItems.map(it => it.sideQuestions || [])),
        groupItems.map(it => `${it.id}:${it.status}:${it.carrierOnly ? 1 : 0}:${it.activeSubagents || 0}:${it.externalWorkers || 0}:${it.externalWaiting || 0}:${it.stepCount || 0}:${it.updatedAtMs || 0}:${it.title}:${it.projectName}`).join(',')
      ].join('|');

      let previewFallbackRow = null;
      if (beamOn && previewOn && runningMap.size === 0 && rows.length > 0) {
        previewFallbackRow = rows.find(r => {
          const cid = extractRowConversationId(r);
          return activeId && cid === activeId;
        }) || rows[0];
      }

      const rowDecorations = new Map();
      if (beamOn) for (const row of rows) {
        const cid = extractRowConversationId(row);
        const info = (cid && runningMap.get(cid))
          || (cid && activeChildMap.has(cid) ? { status: activeChildMap.get(cid) } : null)
          || (row === previewFallbackRow ? { status: 'running' } : null);
        if (info) {
          const beamStatus = info.status === 'external' && info.externalWaiting > 0 ? 'waiting' : info.status;
          const rowSpinners = hideSpinner && info.status !== 'external' ? findNativeSpinners(row) : [];
          rowDecorations.set(row, { status: beamStatus, spinners: rowSpinners });
        }
      }
      const subtaskDecorations = new Map();
      for (const node of subagentNodes) {
        if (!hideSpinner || !node || node.matches?.('.agy-sidebar-row')) continue;
        const subId = String(node.getAttribute?.('data-cascade-id') || node.dataset?.cascadeId || '').trim()
          || extractConversationIdFromHref(node.querySelector?.('a[href^="/c/"]')?.getAttribute?.('href') || '');
        const isSubActive = subId
          ? runningMap.has(subId) || activeChildMap.has(subId)
          : rowDecorations.has(node.closest?.('.agy-sidebar-row'));
        if (isSubActive) subtaskDecorations.set(node, findNativeSpinners(node));
      }
      syncDocAttributes();
      syncNativeGroupMetrics(opts, activeId);
      for (const row of rows) {
        const info = rowDecorations.get(row);
        if (info) applyRowDecoration(row, info.status, hideSpinner, info.spinners);
        else if (row.dataset?.agySbRunning || row.querySelector?.('[data-agy-powertools-root="sidebar-beam"]')) {
          clearRowDecoration(row);
        }
      }
      for (const node of subagentNodes) {
        if (!node || node.matches?.('.agy-sidebar-row')) continue;
        if (subtaskDecorations.has(node)) {
          if (node.dataset) node.dataset.agySbSubtaskActive = 'true';
          node.setAttribute?.('data-agy-sb-subtask-active', 'true');
          markNativeSpinners(node, true, subtaskDecorations.get(node));
        } else if (
          node.dataset?.agySbSubtaskActive
          || node.getAttribute?.('data-agy-sb-subtask-active')
          || node.querySelector?.('[data-agy-sb-native-spinner]')
        ) {
          clearSubtaskDecoration(node);
        }
      }

      if (hoveredAnchor && hoveredAnchor.isConnected === false) {
        hideHoverCard(false);
      } else if (hoveredItemId && hoveredSource === 'group' && !groupItems.some(it => it.id === hoveredItemId)) {
        hideHoverCard(false);
      }

      if (force || sig !== lastRowSyncKey) {
        lastRowSyncKey = sig;
        emitMonitor();
      }
    }

    function ensureStoreSubscription() {
      if (disposed || storeUnsub || typeof env.adapter?.subscribeStore !== 'function') return;
      try {
        const unsub = env.adapter.subscribeStore(() => {
          storeRevision++;
          if (disposed || storeTimer) return;
          storeTimer = setTimeout(() => {
            storeTimer = null;
            if (!disposed) sync();
          }, 120);
        });
        if (typeof unsub === 'function') { storeUnsub = unsub; storeRevision++; }
      } catch {}
    }

    function RunningGroup() {
      if (R?.useSyncExternalStore) R.useSyncExternalStore(subscribe, () => monitorRev);
      const [isCollapsed, setIsCollapsed] = R?.useState ? R.useState(() => collapsed) : [collapsed, () => {}];
      const opts = env.options?.() || {};
      const activeId = env.currentId?.() || '';
      const compact = Boolean(opts.sidebarRunningGroupCompact);
      const visible = Boolean(opts.enabled && opts.sidebarRunningGroup);
      const items = visible ? getGroupItems() : [];
      if (R?.useEffect) {
        R.useEffect(() => {
          if (!visible || !items.length) return;
          syncNativeGroupMetrics(env.options?.() || {}, env.currentId?.() || '');
          const raf = typeof win?.requestAnimationFrame === 'function'
            ? win.requestAnimationFrame(() => { if (!disposed) syncNativeGroupMetrics(env.options?.() || {}, env.currentId?.() || ''); })
            : null;
          return () => { if (raf != null && typeof win?.cancelAnimationFrame === 'function') win.cancelAnimationFrame(raf); };
        }, [visible, items.length > 0, compact]);
      }
      if (!visible || !items.length) return null;
      const keepRead = keepReadEnabled(opts);
      const hasUnreadSide = item => Boolean(item.sideQuestions?.some(q => q.status === 'unread'));
      const hasReadSide = item => Boolean(item.sideQuestions?.some(q => q.status === 'read'));
      const hasRead = keepRead && items.some(item => item.status === 'read' || hasReadSide(item));
      const hasRunning = items.some(item => item.status !== 'unread' && item.status !== 'read');
      const hasUnread = items.some(item => item.status === 'unread' || item.status === 'read' || hasUnreadSide(item));
      const activeBadgeCount = items.filter(item => item.status !== 'read' || hasUnreadSide(item)).length;
      const groupTitle = hasUnread && !hasRunning
        ? (hasRead && activeBadgeCount === 0 ? uiText('已读', 'Read') : uiText('未读', 'Unread'))
        : (hasUnread && hasRunning ? uiText('未读 / 进行中', 'Unread / Running') : uiText('进行中', 'Running'));
      const beamOn = Boolean(opts.sidebarRunningBeam);
      const hideSpinner = Boolean(beamOn && opts.sidebarHideNativeSpinner);
      const toggleCollapse = () => {
        collapsed = !isCollapsed;
        setIsCollapsed(collapsed);
      };
      const iconEl = (name, size, extra) => {
        if (typeof env.icon === 'function') return env.icon(name, size, extra);
        return h('span', { 'aria-hidden': true, ...(extra || {}) }, name === 'chevron_right' ? '›' : '');
      };
      const runningSpinner = () => h('span', {
        className: 'pt-run-spinner',
        'data-testid': 'agy-run-indicator-running',
        'aria-hidden': true
      },
        h('span', { className: 'pt-run-spinner-dot' }),
        h('span', { className: 'pt-run-spinner-dot' }),
        h('span', { className: 'pt-run-spinner-dot' }),
        h('span', { className: 'pt-run-spinner-dot' }));
      const statusBadge = item => {
        if (item.preview) {
          return h('span', { className: 'pt-run-status-wrap' },
            h('span', { className: 'pt-run-badge', 'data-tone': 'preview', 'data-testid': 'agy-run-badge-preview' }, uiText('预览', 'Preview')),
            !hideSpinner && runningSpinner());
        }
        if (item.status === 'waiting') return h('span', { className: 'pt-run-badge', 'data-tone': 'waiting', 'data-testid': 'agy-run-badge-waiting' }, uiText('待确认', 'Waiting'));
        if (item.status === 'stopping') return h('span', { className: 'pt-run-badge', 'data-tone': 'stopping', 'data-testid': 'agy-run-badge-stopping' }, uiText('停止中', 'Stopping'));
        if (item.status === 'read') return null;
        if (item.status === 'unread') {
          return h('span', {
            className: 'pt-run-unread-dot',
            role: 'img',
            'aria-label': uiText('未读', 'Unread'),
            'data-testid': 'agy-run-badge-unread'
          });
        }
        if (item.status === 'external') {
          if (item.externalWaiting > 0) {
            return h('span', { className: 'pt-run-badge', 'data-tone': 'waiting', 'data-testid': 'agy-run-badge-ext-waiting' },
              item.externalWaiting > 1 ? `${item.externalWaiting} ${uiText('等待回复', 'Waiting for reply')}` : uiText('等待回复', 'Waiting for reply'));
          }
          const extLabel = item.externalWorkers > 1
            ? `${item.externalWorkers} ${uiText('外部后台', 'External bg')}`
            : uiText('外部后台', 'External bg');
          return h('span', { className: 'pt-run-badge', 'data-tone': 'external', 'data-testid': 'agy-run-badge-external' }, extLabel);
        }
        const subBadge = item.activeSubagents > 0
          ? h('span', { className: 'pt-run-badge', 'data-tone': 'subagent', 'data-testid': 'agy-run-badge-subagents' },
              uiText(`${item.activeSubagents} 子任务`, `${item.activeSubagents} sub`))
          : null;
        const extBadge = item.externalWorkers > 0
          ? h('span', {
              className: 'pt-run-badge',
              'data-tone': item.externalWaiting > 0 ? 'waiting' : 'external',
              'data-testid': item.externalWaiting > 0 ? 'agy-run-badge-ext-waiting' : 'agy-run-badge-external'
            }, item.externalWaiting > 0
              ? uiText('等待回复', 'Waiting for reply')
              : (item.externalWorkers > 1 ? `${item.externalWorkers} ${uiText('外部后台', 'External bg')}` : uiText('外部后台', 'External bg')))
          : null;
        const spinnerEl = hideSpinner ? null : runningSpinner();
        if (!subBadge && !extBadge && !spinnerEl) return null;
        return h('span', { className: 'pt-run-status-wrap' }, subBadge, extBadge, spinnerEl);
      };
      const onSideQuestionClick = async (event, item, question) => {
        if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey || event.button !== 0) return;
        event.preventDefault?.();
        hideHoverCard(false);
        try {
          if (env.currentId?.() !== item.id) await env.navigateToConversation?.(item.id, item.projectId || '');
        } catch { return; }
        try { env.adapter?.focusSideQuestion?.(item.id, question.id); } catch {}
        const unreadEntry = unreadSideQuestions.get(question.id);
        if (unreadSideQuestions.delete(question.id)) {
          sideQuestionSnapshot = null;
          if (keepReadEnabled(env.options?.()) && !dismissed.get(item.id)?.hard) {
            deleteDismissed(item.id);
            rememberReadSideQuestion(item, { ...(unreadEntry?.question || {}), ...question });
            const nativeUnread = lastSeenUnread.get(item.id);
            if (nativeUnread || (item.status === 'unread' && !item.sideQuestionCarrier)) {
              lastSeenUnread.set(item.id, { item: nativeUnread?.item || item, viewed: true });
            }
          }
          sync(true);
        }
      };
      const onGroupEnter = () => { pointerInGroup = true; };
      const onGroupLeave = () => {
        const wasIn = pointerInGroup;
        pointerInGroup = false;
        hideHoverCard(true);
        if (wasIn && (flushNonCurrentRetained() || keepReadEnabled(env.options?.()))) sync(true);
      };
      return h('section', {
        className: 'pt-run-group',
        'data-testid': 'agy-sidebar-running-group',
        'data-compact': compact ? 'true' : undefined,
        'data-resizable': !isCollapsed ? 'true' : undefined,
        'aria-label': uiText('进行中会话监控', 'Running conversations'),
        onPointerEnter: onGroupEnter,
        onMouseEnter: onGroupEnter,
        onPointerLeave: onGroupLeave,
        onMouseLeave: onGroupLeave
      },
        h('div', { className: 'pt-run-head' },
          h('button', {
            type: 'button',
            className: 'pt-run-toggle',
            'aria-expanded': String(!isCollapsed),
            'data-testid': 'agy-sidebar-running-toggle',
            onClick: toggleCollapse
          },
            h('span', { className: 'truncate' }, groupTitle),
            iconEl('chevron_right', 12, { className: 'pt-run-chev', 'aria-hidden': true }),
            h('span', { className: 'pt-run-count', 'data-testid': 'agy-sidebar-running-count' }, String(activeBadgeCount))),
          hasRead && h('button', {
            type: 'button',
            className: 'pt-run-clear-read',
            title: uiText('清空已读', 'Clear read'),
            'data-testid': 'agy-sidebar-running-clear-read',
            onClick: event => {
              if (!keepReadEnabled(env.options?.())) return;
              hideHoverCard(false);
              event.currentTarget?.parentElement?.querySelector?.('.pt-run-toggle')?.focus?.();
              const dirById = env.adapter?.conversationDirectory?.()?.byId || null;
              const dismissSnap = (id, snap, fromActive = false) => recordDismissed(id, {
                atMs: Math.max(snap?.updatedAtMs || 0, dirById?.[id]?.updatedAtMs || 0),
                stepCount: snap?.stepCount || 0,
                hard: false,
                fromActive,
                wasMarked: Boolean(snap?.markedAsUnread)
              });
              const filter = activeMachineFilter();
              const inScope = item => {
                if (!filter) return true;
                const projectId = dirById?.[item.id]?.projectId;
                return filter.matches(projectId ? { ...item, projectId } : item);
              };
              for (const [id, item] of retainedItems) {
                if (!inScope(item)) continue;
                dismissSnap(id, item);
                retainedItems.delete(id);
              }
              for (const [id, { parent }] of retainedSideQuestions) {
                if (!inScope(parent)) continue;
                if (!lastSeenActive.has(parent.id)) dismissSnap(parent.id, parent);
                retainedSideQuestions.delete(id);
              }
              for (const [id, entry] of lastSeenUnread) {
                if (entry.viewed && inScope(entry.item)) { entry.viewed = false; dismissSnap(id, entry.item); }
              }
              for (const [id, fallback] of viewedFinished) {
                const item = lastSeenActive.get(id) || fallback;
                if (!inScope(item)) continue;
                dismissSnap(id, item, lastSeenActive.has(id));
                viewedFinished.delete(id);
              }
              // Only dismiss locally focused pending items; remote-pending items are not read yet and must not block future unread transitions.
              for (const [id, entry] of pendingFinish) {
                if (!inScope(entry.item)) continue;
                if (!entry.requireViewed) dismissSnap(id, entry.item);
                pendingFinish.delete(id);
              }
              sync(true);
            }
          }, uiText('清空已读', 'Clear read'))),
        !isCollapsed && h('div', {
          className: 'pt-run-list',
          role: 'list',
          'data-testid': 'agy-sidebar-running-list',
          style: { maxHeight: `${listMaxHeight}px` },
          onScroll: () => hideHoverCard(false),
          onPointerLeave: () => hideHoverCard(true)
        },
          ...items.flatMap(item => {
            const isCurrent = Boolean(!item.preview && activeId && item.id === activeId);
            const isUnreadOrRead = item.status === 'unread' || item.status === 'read';
            const showItemBeam = beamOn && !isUnreadOrRead;
            const href = item.preview ? undefined : `/c/${encodeURIComponent(item.id)}`;
            const badge = statusBadge(item);
            const parent = h(item.preview ? 'div' : 'a', {
              key: item.id,
              role: 'listitem',
              href,
              className: 'pt-run-item',
              'aria-current': isCurrent ? 'page' : undefined,
              'data-testid': 'agy-sidebar-running-item',
              'data-conversation-id': item.id,
              'data-status': item.status || 'running',
              'data-agy-sb-running': showItemBeam ? 'true' : undefined,
              'data-agy-sb-state': showItemBeam ? (item.status === 'external' && item.externalWaiting > 0 ? 'waiting' : (item.status || 'running')) : undefined,
              onPointerEnter: event => scheduleHoverCard(item, event.currentTarget, false, 'group', false),
              onMouseEnter: event => { if (hoveredItemId !== item.id || hoveredAnchor !== event.currentTarget) scheduleHoverCard(item, event.currentTarget, false, 'group', false); },
              onPointerLeave: () => hideHoverCard(true),
              onMouseLeave: () => hideHoverCard(true),
              onFocus: event => scheduleHoverCard(item, event.currentTarget, true, 'group', true),
              onBlur: () => hideHoverCard(false),
              onPointerDown: () => hideHoverCard(false),
              onClick: item.preview ? undefined : event => {
                hideHoverCard(false);
                if (!event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey && event.button === 0) {
                  event.preventDefault?.();
                  const keepReadNow = keepReadEnabled(env.options?.());
                  retainUnreadItem(item);
                  if (!keepReadNow) removeUnreadSideQuestions(item.id);
                  env.onConversationOpen?.(item.id);
                  void env.navigateToConversation?.(item.id, item.projectId || '');
                }
              }
            },
              showItemBeam && h('span', { className: 'agy-sb-beam-layer', 'data-agy-powertools-root': 'sidebar-beam', 'aria-hidden': true },
                h('span', { className: 'agy-sb-beam-glow' }, h('span', { className: 'agy-sb-fade' }, h('span', { className: 'agy-sb-slide' }, h('span', { className: 'agy-sb-plume' }, h('span', { className: 'agy-sb-p1' }), h('span', { className: 'agy-sb-p2' }), h('span', { className: 'agy-sb-p3' }))))),
                h('span', { className: 'agy-sb-beam-border' }, h('span', { className: 'agy-sb-fade' }, h('span', { className: 'agy-sb-slide' }, h('span', { className: 'agy-sb-edge' }, h('span', { className: 'agy-sb-p1' }), h('span', { className: 'agy-sb-p2' }), h('span', { className: 'agy-sb-p3' })))))),
              h('div', { className: 'pt-run-top' },
                h('span', { className: 'pt-run-title' }, item.title || item.id),
                badge),
              !compact && (item.projectName || item.stepCount > 0) && h('div', { className: 'pt-run-meta' },
                item.projectName && h('span', { className: 'pt-run-proj' },
                  iconEl('folder', 11, { 'aria-hidden': true }),
                  h('span', { className: 'truncate' }, item.projectName)),
                item.stepCount > 0 && h('span', { className: 'pt-run-steps' },
                  uiText(`${item.stepCount} 步`, `${item.stepCount} ${item.stepCount === 1 ? 'step' : 'steps'}`))));
            const row = keepRead && item.status === 'read'
              ? h('div', { key: item.id, className: 'pt-run-row' }, parent, h('button', {
                type: 'button',
                className: 'pt-run-dismiss',
                title: uiText('移除已查看会话', 'Dismiss read chat'),
                'aria-label': uiText('移除已查看会话', 'Dismiss read chat'),
                'data-testid': 'agy-sidebar-running-dismiss-read',
                onClick: event => {
                  if (!keepReadEnabled(env.options?.())) return;
                  const prevRetained = retainedItems.get(item.id);
                  const removedParent = retainedItems.delete(item.id);
                  const removedSides = removeRetainedSideQuestions(item.id);
                  if (!removedParent && !removedSides) return;
                  viewedFinished.delete(item.id);
                  pendingFinish.delete(item.id);
                  const dirEntry = env.adapter?.conversationDirectory?.()?.byId?.[item.id] || null;
                  recordDismissed(item.id, {
                    atMs: Math.max(prevRetained?.updatedAtMs || 0, item?.updatedAtMs || 0, dirEntry?.updatedAtMs || 0),
                    stepCount: Math.max(prevRetained?.stepCount || 0, item?.stepCount || 0),
                    hard: false,
                    fromActive: lastSeenActive.has(item.id),
                    wasMarked: Boolean((prevRetained || item)?.markedAsUnread)
                  });
                  hideHoverCard(false);
                  event.currentTarget?.closest?.('.pt-run-group')?.querySelector?.('.pt-run-toggle')?.focus?.();
                  sync(true);
                }
              }, '×'))
              : parent;
            const children = (item.sideQuestions || []).map(question => {
              const title = question.title || uiText('侧边对话', 'Side Question');
              const isReadSide = keepRead && question.status === 'read';
              const link = h('a', {
                href,
                className: 'pt-run-side-question',
                'data-testid': 'agy-sidebar-running-side-question',
                'data-side-question-id': question.id,
                'data-status': question.status,
                onClick: event => onSideQuestionClick(event, item, question)
              }, iconEl('chat_add_on', 13, { 'aria-hidden': true }),
              h('span', { className: 'pt-run-title', title }, title), statusBadge(question));
              return h('div', {
                key: `side-question:${item.id}:${question.id}`,
                role: 'listitem',
                className: isReadSide ? 'pt-run-side-row' : undefined
              }, link, isReadSide && h('button', {
                type: 'button',
                className: 'pt-run-dismiss pt-run-side-dismiss',
                title: uiText('移除', 'Remove'),
                'aria-label': uiText('移除', 'Remove'),
                'data-testid': `agy-running-dismiss-side-${question.id}`,
                onClick: event => {
                  event?.stopPropagation?.();
                  if (!keepReadEnabled(env.options?.()) || !retainedSideQuestions.delete(question.id)) return;
                  hideHoverCard(false);
                  event.currentTarget?.closest?.('.pt-run-group')?.querySelector?.('.pt-run-toggle')?.focus?.();
                  sync(true);
                }
              }, '×'));
            });
            return [row, ...children];
          })),
        !isCollapsed && h('div', {
          className: 'pt-run-resize',
          role: 'separator',
          'aria-orientation': 'horizontal',
          'aria-label': uiText('调整监控分组高度', 'Resize monitor group height'),
          'aria-valuemin': MIN_LIST_HEIGHT,
          'aria-valuemax': maxListHeightLimit(),
          'aria-valuenow': listMaxHeight,
          tabIndex: 0,
          'data-testid': 'agy-sidebar-running-resize',
          'data-resizing': isResizing ? 'true' : undefined,
          'data-pt-tip': uiText('拖拽调整高度，双击恢复默认', 'Drag to resize height; double-click to reset'),
          'data-pt-tip-place': 'right',
          onPointerDown: startResize,
          onMouseDown: event => { if (!isResizing) startResize(event); },
          onDoubleClick: event => {
            event.preventDefault?.();
            setListHeight(null, true);
          },
          onKeyDown: event => {
            if (event.key === 'ArrowDown') { event.preventDefault?.(); setListHeight(listMaxHeight + 24, true); }
            else if (event.key === 'ArrowUp') { event.preventDefault?.(); setListHeight(listMaxHeight - 24, true); }
            else if (event.key === 'Home' || event.key === '0') { event.preventDefault?.(); setListHeight(null, true); }
          }
        }, h('span', { className: 'pt-run-resize-bar', 'aria-hidden': true })));
    }

    function dispose() {
      disposed = true;
      syncTitlePrefixes(false);
      syncPinnedProjects(false);
      syncExternalRowBadges(collectSidebarRows(), new Map(), false, true);
      activeResizeCleanup?.();
      nativeRowHoverCleanup?.();
      hideHoverCard(false);
      hoverCard?.remove?.();
      hoverCard = null;
      removeStaleHoverCards(null);
      previewCache.clear();
      previewStateCache.clear();
      previewInflight.clear();
      clearRetentionState();
      if (storeTimer) { clearTimeout(storeTimer); storeTimer = null; }
      if (storeUnsub) { try { storeUnsub(); } catch {} storeUnsub = null; }
      if (doc?.querySelectorAll) {
        for (const row of doc.querySelectorAll('.agy-sidebar-row')) clearRowDecoration(row);
        for (const node of doc.querySelectorAll('[data-testid="subagent-node"]')) clearSubtaskDecoration(node);
      }
      doc?.documentElement?.removeAttribute?.('data-agy-sb-palette');
      doc?.documentElement?.removeAttribute?.('data-agy-sb-style');
      doc?.documentElement?.removeAttribute?.('data-agy-sb-quota-tone');
      doc?.documentElement?.removeAttribute?.('data-agy-sb-hide-spinner');
      doc?.documentElement?.style?.removeProperty?.('--agy-sb-beam-speed');
      clearNativeGroupMetrics();
      style?.remove?.();
      listeners.clear();
    }

    return {
      sync,
      RunningGroup,
      machineChanged: emitMonitor,
      dispose,
      getRunningItems,
      getGroupItems,
      clearRetained,
      noteViewedFinished,
      hideHoverCard
    };
  }

  globalThis.__agySidebarMonitor = createSidebarMonitor;
  globalThis.__agySidebarMonitorHelpers = {
    PALETTE_DEFS,
    QUOTA_TONE_DEFS,
    BEAM_STYLES,
    expandPaletteStops,
    resolveEffectivePalette,
    resolveEffectiveStyle,
    extractConversationIdFromHref,
    findNativeSpinner,
    findNativeSpinners,
    cleanPreviewText,
    formatHoverTime,
    extractConversationPreview,
    buildStylesheet,
    indexActiveExternalWorkers,
    externalWorkersMapSig
  };
})();
