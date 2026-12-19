export type Locale = 'zh' | 'en';

export interface Translations {
  appTitle: string;
  appSubtitle: string;
  importFolder: string;
  importZip: string;
  reloadMod: string;
  frameTable: string;
  exportBtn: string;
  exportPng: string;
  exportGif: string;
  exportMarkdown: string;
  exportCsv: string;
  copiedToast: string;
  exportedPngToast: string;
  exportedGifToast: string;
  exportingGif: string;
  modSelectLabel: string;
  searchPlaceholder: string;
  allCategories: string;
  categories: {
    normals: string;
    strongs: string;
    aerials: string;
    specials: string;
    extra: string;
    taunts: string;
    movement: string;
    sprites: string;
  };
  moveTags: {
    counter: string;
    grab: string;
    stance: string;
    super: string;
  };
  toolbar: {
    sprite: string;
    hitbox: string;
    hurtbox: string;
    angle: string;
    projectile: string;
    grid: string;
    simMove: string;
    flip: string;
    whiff: string;
    dummy: string;
    dummyTitle: string;
    airSprite: string;
    altSprite: string;
    defaultSprite: string;
    zoom: string;
    resetView: string;
  };
  forms: {
    label: string;
    defaultName: string;
    tip: string;
  };
  dummyBar: {
    label: string;
    stand: string;
    crouch: string;
    overlap: string;
    inFront: string;
    dragHint: string;
  };
  palette: {
    label: string;
    rawMask: string;
    noPalette: string;
    shaderOverrideTip: string;
  };
  timeline: {
    play: string;
    pause: string;
    prev: string;
    next: string;
    frame: string;
    startup: string;
    charge: string;
    active: string;
    recovery: string;
    whiffExtra: string;
    hitMode: string;
    whiffMode: string;
    branchToggle: string;
    branchPhase: string;
  };
  tabs: {
    overview: string;
    windows: string;
    scripts: string;
    character: string;
  };
  stats: {
    totalFrames: string;
    hitVsWhiff: string;
    startup: string;
    activeFrames: string;
    recovery: string;
    landingLag: string;
    maxXReach: string;
    maxUpReach: string;
    minXReach: string;
    maxDamage: string;
    chargeWindow: string;
    noHitbox: string;
    framesUnit: string;
    offLedge: string;
    sourceFile: string;
    spriteInfo: string;
    oversizedRepacked: string;
    hurtboxFallback: string;
    offsetFallback: string;
  };
  hitboxTable: {
    title: string;
    id: string;
    frames: string;
    bounds: string;
    dmgKb: string;
    angle: string;
    hitpause: string;
    meta: string;
    dynamic: string;
    dynPreviewHint: string;
    dynPreviewActive: string;
    projectileTag: string;
    inheritedFrom: string;
    shapeCircle: string;
    shapeRect: string;
    shapeRoundRect: string;
    projSpeed: string;
    projGravity: string;
    noHitboxes: string;
  };
  windowTable: {
    title: string;
    win: string;
    frames: string;
    len: string;
    anim: string;
    vel: string;
    flags: string;
    whiffTag: string;
    chargeTag: string;
    cancelTag: string;
    invulnTag: string;
    gotoTag: string;
    branchTag: string;
  };
  scriptsPanel: {
    dynamicTitle: string;
    noDynamic: string;
    rawAttackSource: string;
    dynamicNote: string;
  };
  charPanel: {
    metadata: string;
    author: string;
    version: string;
    scale: string;
    smallSpritesOn: string;
    smallSpritesOff: string;
    movementStats: string;
    parserSummary: string;
    attacksParsed: string;
    spritesIndexed: string;
    oversizedFixed: string;
    parseTime: string;
    diagnostics: string;
    noDiagnostics: string;
  };
  frameTableModal: {
    title: string;
    close: string;
    filterCategory: string;
    searchMove: string;
    move: string;
    startup: string;
    active: string;
    totalHit: string;
    totalWhiff: string;
    recovery: string;
    landingLag: string;
    maxDmg: string;
    reachX: string;
    reachY: string;
    hitboxes: string;
    copyMd: string;
    downloadCsv: string;
    clickRowHint: string;
  };
  dropOverlay: {
    title: string;
    subtitle: string;
  };
  library: {
    title: string;
    subtitle: string;
    searchPlaceholder: string;
    tabLibrary: string;
    tabLoaded: string;
    onlyChars: string;
    allTypes: string;
    openLibraryBtn: string;
    scanningProgress: string;
    emptyLibraryHint: string;
    loadedTag: string;
    currentTag: string;
    demoTag: string;
    wipTag: string;
    switchCharTip: string;
    typeChar: string;
    typeBuddy: string;
    typeStage: string;
    typeOther: string;
    showingCount: string;
    selectAll: string;
    clearSelection: string;
    importSelected: string;
    importAllFiltered: string;
    batchImporting: string;
    cancelImport: string;
    batchDoneToast: string;
    clearLoaded: string;
    removeLoadedTip: string;
    batchHint: string;
    favoritesOnly: string;
    favoriteAdd: string;
    favoriteRemove: string;
    noFavoritesHint: string;
    savedFavCachedToast: string;
    savedFavOnlyKeyToast: string;
    exportFavs: string;
    importFavs: string;
    importedFavsToast: string;
    restoredFavsToast: string;
    restoredSavedToast: string;
    cacheQuotaToast: string;
    cachedTag: string;
  };
  hud: {
    frame: string;
    window: string;
    spriteFrame: string;
    activeHb: string;
    none: string;
    cursorHint: string;
    emptyStateTitle: string;
    emptyStateDesc: string;
    loading: string;
    importError: string;
    noValidModFound: string;
  };
}

export const LOCALES: Record<Locale, Translations> = {
  zh: {
    appTitle: 'ROA Frame Viewer',
    appSubtitle: '创意工坊招式帧数据 & 判定框查看器',
    importFolder: '打开文件夹',
    importZip: '导入 ZIP',
    reloadMod: '重载目录',
    frameTable: '全招式帧表',
    exportBtn: '导出',
    exportPng: '导出当前帧 PNG',
    exportGif: '导出招式动图 GIF',
    exportMarkdown: '复制 Markdown 帧表',
    exportCsv: '下载 CSV 帧表',
    copiedToast: '已复制到剪贴板',
    exportedPngToast: '已导出当前帧 PNG',
    exportedGifToast: '已导出招式动图 GIF',
    exportingGif: '正在渲染 GIF...',
    modSelectLabel: '当前角色',
    searchPlaceholder: '搜索招式名 / AT_ 常量...',
    allCategories: '全部',
    categories: {
      normals: '地面普攻',
      strongs: '重击',
      aerials: '空中攻击',
      specials: '特殊技',
      extra: '扩展 / 派生',
      taunts: '嘲讽 / 演出',
      movement: '基础动作',
      sprites: '未绑定贴图',
    },
    moveTags: {
      counter: '格挡 / 反击',
      grab: '投技 / 抓取',
      stance: '形态 / 状态切换',
      super: '大招 / 必杀',
    },
    toolbar: {
      sprite: '角色贴图',
      hitbox: '攻击框',
      hurtbox: '受击框',
      angle: '击飞角',
      projectile: '弹道',
      grid: '像素标尺',
      simMove: '位移模拟',
      flip: '翻转',
      whiff: '挥空帧 (1.5×)',
      dummy: '稻草人',
      dummyTitle: '显示 / 隐藏参考体型稻草人（可比对角色身高体宽与招式命中）',
      airSprite: '空中贴图',
      altSprite: '贴图变体',
      defaultSprite: '默认贴图',
      zoom: '缩放',
      resetView: '重置视图',
    },
    forms: {
      label: '形态 / 分支',
      defaultName: '默认形态',
      tip: '自动检测到的角色条件分支形态（如替身 / 分身 / 模式切换），点击直接切换完整招式集与参数',
    },
    dummyBar: {
      label: '参考体型',
      stand: '站立',
      crouch: '下蹲',
      overlap: '叠放 (0,0)',
      inFront: '前方 (+56)',
      dragHint: '可直接在画布拖动',
    },
    palette: {
      label: '皮肤配色',
      rawMask: '原始色卡',
      noPalette: '未检测到 colors.gml',
      shaderOverrideTip: '已应用 init_shader.gml 覆写',
    },
    timeline: {
      play: '播放',
      pause: '暂停',
      prev: '上一帧',
      next: '下一帧',
      frame: '帧',
      startup: '前摇',
      charge: '蓄力',
      active: '判定生效',
      recovery: '收招',
      whiffExtra: '挥空延长',
      hitMode: '命中',
      whiffMode: '挥空',
      branchToggle: '分支窗口',
      branchPhase: '分支',
    },
    tabs: {
      overview: '概览 & 判定',
      windows: '窗口明细',
      scripts: '动态脚本',
      character: '角色参数',
    },
    stats: {
      totalFrames: '总帧数 (命中 / 挥空)',
      hitVsWhiff: '命中 / 挥空',
      startup: '首发帧 (Startup)',
      activeFrames: '持续帧 (Active)',
      recovery: '收招帧 (Recovery)',
      landingLag: '着陆硬直 (Landing Lag)',
      maxXReach: '最远前伸 (+X)',
      maxUpReach: '最高上触 (-Y)',
      minXReach: '后方边界 (Min X)',
      maxDamage: '最高单框伤害',
      chargeWindow: '蓄力窗口',
      noHitbox: '无判定',
      framesUnit: 'f',
      offLedge: '可越台边缘',
      sourceFile: '源码',
      spriteInfo: '贴图',
      oversizedRepacked: '超宽条已切片重排',
      hurtboxFallback: '默认受击框回退',
      offsetFallback: '未设 load.gml 偏移 (居中估算)',
    },
    hitboxTable: {
      title: '攻击判定框明细 (Hitboxes)',
      id: '判定',
      frames: '生效帧',
      bounds: '坐标范围 (X / Y)',
      dmgKb: '伤害 / 击飞 (BKB+KBS)',
      angle: '角度 / 翻转',
      hitpause: '卡肉 / 硬直倍率',
      meta: '优先级 / 组 / 形状',
      dynamic: '动态生成',
      dynPreviewHint: '点击预览',
      dynPreviewActive: '预览中',
      projectileTag: '飞行道具',
      inheritedFrom: '继承自',
      shapeCircle: '椭圆',
      shapeRect: '矩形',
      shapeRoundRect: '圆角矩形',
      projSpeed: '初速',
      projGravity: '重力',
      noHitboxes: '该招式未定义静态攻击判定框',
    },
    windowTable: {
      title: '动作窗口明细 (Windows)',
      win: '窗口',
      frames: '帧区间',
      len: '时长',
      anim: '图帧',
      vel: '速度 (H/V)',
      flags: '属性标记',
      whiffTag: '挥空1.5×',
      chargeTag: '蓄力',
      cancelTag: '可取消',
      invulnTag: '无敌/霸体',
      gotoTag: '跳转',
      branchTag: '分支窗口',
    },
    scriptsPanel: {
      dynamicTitle: '关联动态脚本片段',
      noDynamic: '未在 attack_update / set_attack / hit_player 等脚本中检测到该招式的动态引用。',
      rawAttackSource: '招式定义源码 (.gml)',
      dynamicNote: '该招式包含动态运行逻辑，实际对战中可能存在条件派生、额外位移或动态生成判定框。',
    },
    charPanel: {
      metadata: '角色信息',
      author: '作者',
      version: '版本',
      scale: '像素缩放',
      smallSpritesOn: 'small_sprites = 1 (2× 渲染)',
      smallSpritesOff: 'small_sprites = 0 (1× 原尺寸)',
      movementStats: '基础移动与物理参数 (init.gml)',
      parserSummary: '解析统计',
      attacksParsed: '招式文件 / 识别招式',
      spritesIndexed: '索引贴图数',
      oversizedFixed: '超宽条 (>8192px)',
      parseTime: '本地解析耗时',
      diagnostics: '解析诊断信息',
      noDiagnostics: '无解析警告，所有脚本顺利通过 GML 解释器。',
    },
    frameTableModal: {
      title: '全角色招式帧数据总表',
      close: '关闭',
      filterCategory: '分类筛选',
      searchMove: '筛选招式...',
      move: '招式',
      startup: '首发',
      active: '持续',
      totalHit: '总帧(命)',
      totalWhiff: '总帧(挥)',
      recovery: '收招',
      landingLag: '着陆硬直',
      maxDmg: '最高伤',
      reachX: '前伸+X',
      reachY: '上触-Y',
      hitboxes: '判定数',
      copyMd: '复制 Markdown',
      downloadCsv: '导出 CSV',
      clickRowHint: '点击任意招式行即可跳转查看，点击表头可排序',
    },
    dropOverlay: {
      title: '松开鼠标即可本地解析 ROA 角色',
      subtitle: '支持拖入单个角色文件夹、包含多个 Mod 的父目录或 .zip 压缩包 · 纯本地运行不上传任何文件',
    },
    library: {
      title: '选择角色',
      subtitle: '按角色名、作者或数字 ID 快速检索；可直接选择 Steam 创意工坊 383980 目录按需加载',
      searchPlaceholder: '搜索角色名、作者或数字 ID...',
      tabLibrary: '目录角色库',
      tabLoaded: '已导入角色',
      onlyChars: '仅显示角色',
      allTypes: '全部类型',
      openLibraryBtn: '选择角色/创意工坊目录',
      scanningProgress: '正在索引角色名',
      emptyLibraryHint: '点击右上角「选择角色/创意工坊目录」（支持直接选 Steam 383980 总目录）或拖拽文件夹/ZIP 进来即可按角色名挑选。',
      loadedTag: '已加载',
      currentTag: '当前',
      demoTag: '示例',
      wipTag: 'WIP',
      switchCharTip: '点击切换角色或浏览角色库',
      typeChar: '角色',
      typeBuddy: '伙伴',
      typeStage: '场景',
      typeOther: '其他',
      showingCount: '显示',
      selectAll: '全选当前',
      clearSelection: '取消选择',
      importSelected: '批量导入已选',
      importAllFiltered: '一键导入当前全部',
      batchImporting: '正在批量导入',
      cancelImport: '停止导入',
      batchDoneToast: '批量导入完成，共载入',
      clearLoaded: '清空已导入',
      removeLoadedTip: '从列表移除',
      batchHint: '点击卡片直接单个载入查看，勾选复选框可批量导入多个角色',
      favoritesOnly: '仅看收藏',
      favoriteAdd: '收藏该角色',
      favoriteRemove: '取消收藏',
      noFavoritesHint: '还没有收藏任何角色，点击卡片或左侧角色栏上的星标 ☆ 即可收藏。',
      savedFavCachedToast: '已收藏并写入本地缓存，下次打开自动载入',
      savedFavOnlyKeyToast: '已记录收藏星标（当前 file:// 模式浏览器限制大容量缓存，建议保持 HTML 路径不变或用导出收藏备份）',
      exportFavs: '导出收藏',
      importFavs: '导入收藏',
      importedFavsToast: '已导入收藏记录：',
      restoredFavsToast: '已自动恢复上次收藏的角色：',
      restoredSavedToast: '已保留上次导入的角色（启动仅加载当前角色）：',
      cacheQuotaToast: '浏览器本地缓存空间已满，其余角色仅在本次打开期间保留',
      cachedTag: '已缓存',
    },
    hud: {
      frame: '帧',
      window: '窗口',
      spriteFrame: '图帧',
      activeHb: '活跃判定',
      none: '无活跃判定',
      cursorHint: '滚轮缩放 · 拖拽平移 · Space 播放 · ←/→ 逐帧',
      emptyStateTitle: '拖入任意 ROA 角色文件夹或 .zip 开始分析',
      emptyStateDesc: '完全在浏览器本地运行，零上传、零后端依赖',
      loading: '正在解析角色脚本与贴图...',
      importError: '导入失败：',
      noValidModFound: '未在所选内容中找到有效的 ROA 角色目录（需包含 config.ini 或 scripts/sprites）。',
    },
  },
  en: {
    appTitle: 'ROA Frame Viewer',
    appSubtitle: 'Workshop Frame Data, Hitbox & Palette Inspector',
    importFolder: 'Open Folder',
    importZip: 'Import ZIP',
    reloadMod: 'Reload',
    frameTable: 'Frame Table',
    exportBtn: 'Export',
    exportPng: 'Export Frame PNG',
    exportGif: 'Export Move GIF',
    exportMarkdown: 'Copy Markdown Table',
    exportCsv: 'Download CSV Table',
    copiedToast: 'Copied to clipboard',
    exportedPngToast: 'Exported frame PNG',
    exportedGifToast: 'Exported animated GIF',
    exportingGif: 'Rendering GIF...',
    modSelectLabel: 'Character',
    searchPlaceholder: 'Search move or AT_*...',
    allCategories: 'All',
    categories: {
      normals: 'Normals',
      strongs: 'Strongs',
      aerials: 'Aerials',
      specials: 'Specials',
      extra: 'Extra / Variants',
      taunts: 'Taunt & Misc',
      movement: 'Movement',
      sprites: 'Unbound Sprites',
    },
    moveTags: {
      counter: 'Guard / Counter',
      grab: 'Grab / Throw',
      stance: 'Stance / Mode Switch',
      super: 'Super / Ultimate',
    },
    toolbar: {
      sprite: 'Sprite',
      hitbox: 'Hitboxes',
      hurtbox: 'Hurtbox',
      angle: 'KB Angle',
      projectile: 'Projectiles',
      grid: 'Ruler Grid',
      simMove: 'Sim Motion',
      flip: 'Flip',
      whiff: 'Whiff (1.5×)',
      dummy: 'Dummy',
      dummyTitle: 'Toggle scale reference dummy to compare character size & attack reach',
      airSprite: 'Air Sprite',
      altSprite: 'Sprite Variant',
      defaultSprite: 'Default Sprite',
      zoom: 'Zoom',
      resetView: 'Reset View',
    },
    forms: {
      label: 'Form / Variant',
      defaultName: 'Default',
      tip: 'Auto-detected conditional character forms (e.g. Stand / clone / stance). Click to switch full moveset & stats.',
    },
    dummyBar: {
      label: 'Scale Ref',
      stand: 'Idle',
      crouch: 'Crouch',
      overlap: 'Overlap (0,0)',
      inFront: 'Front (+56)',
      dragHint: 'Drag dummy on canvas',
    },
    palette: {
      label: 'Palette',
      rawMask: 'Raw Mask',
      noPalette: 'No colors.gml',
      shaderOverrideTip: 'init_shader.gml overrides applied',
    },
    timeline: {
      play: 'Play',
      pause: 'Pause',
      prev: 'Prev',
      next: 'Next',
      frame: 'Frame',
      startup: 'Startup',
      charge: 'Charge',
      active: 'Active',
      recovery: 'Recovery',
      whiffExtra: 'Whiff Lag',
      hitMode: 'Hit',
      whiffMode: 'Whiff',
      branchToggle: 'Branch Win',
      branchPhase: 'Branch',
    },
    tabs: {
      overview: 'Overview',
      windows: 'Windows',
      scripts: 'Scripts',
      character: 'Stats',
    },
    stats: {
      totalFrames: 'Total (Hit / Whiff)',
      hitVsWhiff: 'Hit / Whiff',
      startup: 'Startup',
      activeFrames: 'Active',
      recovery: 'Recovery',
      landingLag: 'Landing Lag',
      maxXReach: 'Max Reach (+X)',
      maxUpReach: 'Max Up (-Y)',
      minXReach: 'Back Reach (Min X)',
      maxDamage: 'Peak Damage',
      chargeWindow: 'Charge Window',
      noHitbox: 'None',
      framesUnit: 'f',
      offLedge: 'Off-ledge',
      sourceFile: 'Source',
      spriteInfo: 'Sprite',
      oversizedRepacked: 'Oversized strip repacked',
      hurtboxFallback: 'Default hurtbox fallback',
      offsetFallback: 'Fallback offset (not in load.gml)',
    },
    hitboxTable: {
      title: 'Hitbox Details',
      id: 'Hitbox',
      frames: 'Active',
      bounds: 'Bounds (X / Y)',
      dmgKb: 'Dmg / KB (BKB+KBS)',
      angle: 'Angle / Flipper',
      hitpause: 'Hitpause / Hitstun',
      meta: 'Prio / Group / Shape',
      dynamic: 'Dynamic',
      dynPreviewHint: 'Preview',
      dynPreviewActive: 'Shown',
      projectileTag: 'Projectile',
      inheritedFrom: 'Inherits',
      shapeCircle: 'Ellipse',
      shapeRect: 'Rect',
      shapeRoundRect: 'Rounded',
      projSpeed: 'Speed',
      projGravity: 'Grav',
      noHitboxes: 'No static hitboxes defined for this move.',
    },
    windowTable: {
      title: 'Attack Windows',
      win: 'Win',
      frames: 'Frames',
      len: 'Len',
      anim: 'Anim',
      vel: 'Vel (H/V)',
      flags: 'Flags',
      whiffTag: 'Whiff 1.5×',
      chargeTag: 'Charge',
      cancelTag: 'Cancel',
      invulnTag: 'Invuln/Armor',
      gotoTag: 'Goto',
      branchTag: 'Branch',
    },
    scriptsPanel: {
      dynamicTitle: 'Dynamic Script Snippets',
      noDynamic: 'No references to this AT_* constant found in attack_update / set_attack / hit_player.',
      rawAttackSource: 'Attack Definition Source (.gml)',
      dynamicNote: 'This attack has dynamic script logic; actual matches may spawn extra hitboxes, alter velocity, or branch windows.',
    },
    charPanel: {
      metadata: 'Character Metadata',
      author: 'Author',
      version: 'Version',
      scale: 'Sprite Scale',
      smallSpritesOn: 'small_sprites = 1 (2× scale)',
      smallSpritesOff: 'small_sprites = 0 (1× native)',
      movementStats: 'Physics & Movement (init.gml)',
      parserSummary: 'Parser Telemetry',
      attacksParsed: 'Attack files / Parsed',
      spritesIndexed: 'Indexed sprites',
      oversizedFixed: 'Oversized strips (>8192px)',
      parseTime: 'Parse time',
      diagnostics: 'Parser Diagnostics',
      noDiagnostics: 'Zero warnings — all scripts executed cleanly in the GML interpreter.',
    },
    frameTableModal: {
      title: 'Character Frame Data Summary',
      close: 'Close',
      filterCategory: 'Category',
      searchMove: 'Filter moves...',
      move: 'Move',
      startup: 'Startup',
      active: 'Active',
      totalHit: 'Total (Hit)',
      totalWhiff: 'Total (Whiff)',
      recovery: 'Recovery',
      landingLag: 'Land Lag',
      maxDmg: 'Max Dmg',
      reachX: '+X Reach',
      reachY: '-Y Reach',
      hitboxes: 'Hitboxes',
      copyMd: 'Copy Markdown',
      downloadCsv: 'Export CSV',
      clickRowHint: 'Click any row to inspect move · Click headers to sort',
    },
    dropOverlay: {
      title: 'Drop ROA Character Folder or .ZIP Here',
      subtitle: 'Supports single mod folder, multi-mod parent folder, or .zip archive · 100% local in your browser',
    },
    library: {
      title: 'Select Character',
      subtitle: 'Search by character name, author, or numeric Workshop ID — open your Steam 383980 folder to browse on demand',
      searchPlaceholder: 'Search character name, author, or ID...',
      tabLibrary: 'Folder Library',
      tabLoaded: 'Imported',
      onlyChars: 'Characters Only',
      allTypes: 'All Types',
      openLibraryBtn: 'Open Folder / Workshop Dir',
      scanningProgress: 'Indexing character names',
      emptyLibraryHint: 'Click "Open Folder / Workshop Dir" (supports Steam 383980 directly) or drop a character folder / ZIP to browse by name.',
      loadedTag: 'Loaded',
      currentTag: 'Active',
      demoTag: 'Demo',
      wipTag: 'WIP',
      switchCharTip: 'Click to switch character or browse Workshop library',
      typeChar: 'Char',
      typeBuddy: 'Buddy',
      typeStage: 'Stage',
      typeOther: 'Mod',
      showingCount: 'Showing',
      selectAll: 'Select All',
      clearSelection: 'Clear',
      importSelected: 'Import Selected',
      importAllFiltered: 'Import All Shown',
      batchImporting: 'Batch importing',
      cancelImport: 'Stop',
      batchDoneToast: 'Batch import complete — loaded',
      clearLoaded: 'Clear Imported',
      removeLoadedTip: 'Remove from list',
      batchHint: 'Click a card to open immediately, or tick checkboxes to batch-import multiple characters',
      favoritesOnly: 'Favorites',
      favoriteAdd: 'Add to favorites',
      favoriteRemove: 'Remove from favorites',
      noFavoritesHint: 'No favorite characters yet — click the star ☆ on any character card or banner to pin them here.',
      savedFavCachedToast: 'Favorited & cached locally — auto-restores next time',
      savedFavOnlyKeyToast: 'Starred (browser restricts large IndexedDB cache on file://; keep file path or export favorites backup)',
      exportFavs: 'Export ★',
      importFavs: 'Import ★',
      importedFavsToast: 'Imported favorite IDs: ',
      restoredFavsToast: 'Auto-restored cached favorite characters: ',
      restoredSavedToast: 'Restored saved characters (lazy-loaded on click): ',
      cacheQuotaToast: 'Browser local cache quota reached; remaining characters stay in memory for this session',
      cachedTag: 'Cached',
    },
    hud: {
      frame: 'Frame',
      window: 'Win',
      spriteFrame: 'Spr',
      activeHb: 'Hitboxes',
      none: 'No active hitbox',
      cursorHint: 'Wheel zoom · Drag pan · Space play · ←/→ step',
      emptyStateTitle: 'Drop any ROA character folder or .zip to inspect',
      emptyStateDesc: 'Runs 100% client-side in your browser — zero uploads',
      loading: 'Parsing scripts and indexing sprites...',
      importError: 'Import failed: ',
      noValidModFound: 'No valid ROA Workshop character found (expected config.ini or scripts/sprites).',
    },
  },
};
