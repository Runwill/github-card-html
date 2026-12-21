(function () {
  "use strict";

  var sequence = 0;

  function id(prefix) {
    sequence += 1;
    return "preview-" + prefix + "-" + sequence;
  }

  function text(value) {
    return { id: id("text"), kind: "text", text: value };
  }

  function element(tag, attrs, children) {
    return {
      id: id(tag),
      kind: "element",
      tag: tag,
      attrs: attrs || {},
      children: (children || []).map(function (child) {
        return typeof child === "string" ? text(child) : child;
      })
    };
  }

  function heading(level, label) {
    return element("h" + level, {}, Array.isArray(label) ? label : [label]);
  }

  function paragraph(children, className) {
    return element("p", className ? { class: className } : {}, children);
  }

  function group(children) {
    return element("padding", {}, children);
  }

  function term(key, label) {
    return element("span", { "data-term": key }, [label]);
  }

  var programDocument = {
    id: "program-root-preview",
    kind: "root",
    children: [
      heading(1, "程序"),
      paragraph(["程序说明一项行动如何被提出、检查并结算。它不是玩法摘要，而是所有规则发生时共同使用的判断次序。"], "lead"),
      group([
        heading(2, [term("procedure", "判定程序")]),
        paragraph(["执行一项行动时，依次确认行动者、对象、时机、条件与结果。前一项没有成立，就不继续解释后一项。"]),
        group([
          heading(3, "提出行动"),
          paragraph(["行动者公开声明将要执行的行动，并一次说明所有必须选择的", term("target", "目标"), "与支付内容。"]),
          heading(3, "检查条件"),
          paragraph(["检查行动者是否仍有资格执行、对象是否仍然有效，以及当前", term("timing", "时机"), "是否允许该行动发生。"]),
          heading(3, "产生结果"),
          paragraph(["条件全部成立后产生结果。结果中出现的新", term("event", "事件"), "依同一套程序继续处理，直到本次行动完整结束。"])
        ])
      ]),
      group([
        heading(2, "解释顺序"),
        paragraph(["牌面或技能中更具体的说明优先于通用正文；禁止性说明优先于允许性说明。只有发生直接冲突时才使用这项顺序。"]),
        paragraph(["同一时机需要处理多个事件时，从当前行动者开始，按座次依次确认；每个事件处理完成后，再进入下一个事件。"])
      ]),
      group([
        heading(2, "公开与复核"),
        paragraph(["影响公共状态的选择、费用和结果必须公开。私有信息只公开规则要求的部分，但其数量变化仍应能够被其他玩家复核。"])
      ]),

      heading(1, "流程"),
      paragraph(["流程规定游戏、轮、回合与阶段之间的包含关系。进入下一段流程以前，当前段落产生的事件必须处理完毕。"], "lead"),
      group([
        heading(2, [term("game", "一局游戏")]),
        paragraph(["确定模式、玩家人数、座次与初始角色后，分发起始资源并建立公共区域。所有玩家准备完成，游戏进入第一轮。"]),
        group([
          heading(3, "开始"),
          paragraph(["建立牌堆、弃牌堆与模式要求的附加区域；每名", term("player", "玩家"), "获得初始手牌与初始状态。"]),
          heading(3, "结束"),
          paragraph(["任一胜利条件成立时，先处理当前完整事件，再进行最终检查并记录结果。"])
        ])
      ]),
      group([
        heading(2, [term("round", "一轮")]),
        paragraph(["一轮由所有仍在游戏中的玩家各执行一个回合构成。最后一名玩家的回合结束后，本轮结束，并开始下一轮。"])
      ]),
      group([
        heading(2, [term("turn", "一个回合")]),
        paragraph(["回合依序经过准备、判定、摸牌、出牌、弃牌与结束六个", term("phase", "阶段"), "。除非规则明确改变，阶段不能交换或跳过。"]),
        group([
          heading(3, "准备与判定"),
          paragraph(["先重置仅持续至上个回合结束的状态，再依次处理判定区中的牌与“回合开始时”发生的事件。"]),
          heading(3, "摸牌与出牌"),
          paragraph(["行动者按规定摸牌，随后可以使用牌或发动技能。每次行动均须完成一次判定程序，才可提出下一次行动。"]),
          heading(3, "弃牌与结束"),
          paragraph(["行动者将手牌数调整至当前上限，处理“回合结束时”发生的事件，然后把流程交给下一名玩家。"])
        ])
      ]),

      heading(1, "对象"),
      paragraph(["对象是规则能够指向、改变或移动的事物。对象的身份、所在区域与当前状态共同决定它在程序中的意义。"], "lead"),
      group([
        heading(2, [term("player", "玩家与角色")]),
        paragraph(["玩家作出选择并操控一名角色。角色拥有体力、技能、装备与状态；除非规则另有说明，玩家与其角色在行动归属上视为同一方。"]),
        group([
          heading(3, [term("health", "体力")]),
          paragraph(["角色受到", term("damage", "伤害"), "后失去等量体力。体力不高于零时进入濒死程序，濒死程序结束后仍不高于零的角色死亡。"]),
          heading(3, [term("state", "状态")]),
          paragraph(["状态持续改变对象可执行的行动或被选择的方式。状态的建立、更新与移除都视为可以复核的事件。"])
        ])
      ]),
      group([
        heading(2, [term("card", "牌与区域")]),
        paragraph(["牌由牌名、类别、花色、点数与牌面说明共同确定。牌所在的", term("area", "区域"), "决定它是否公开、由谁控制以及可以执行哪些移动。"]),
        group([
          heading(3, [term("move", "移动")]),
          paragraph(["牌从一个区域离开并进入另一区域称为移动。移动同时记录来源区域、目标区域与执行这次移动的规则。"]),
          heading(3, [term("gain", "获得")]),
          paragraph(["获得表示一张或多张牌进入某名玩家的手牌。只有明确写作获得的移动，才触发与获得有关的事件。"]),
          heading(3, [term("discard", "弃置")]),
          paragraph(["弃置表示牌从当前区域进入弃牌堆。因使用或结算自然进入弃牌堆的牌，不自动视为被弃置。"])
        ])
      ]),
      group([
        heading(2, [term("event", "事件")]),
        paragraph(["事件记录一次已经发生或将要发生的规则变化。事件包含来源、对象、数值和时机；缺少的部分不由界面或玩家自行补足。"]),
        paragraph(["响应事件的效果在原事件完成前插入处理；原事件完成后触发的效果，在其结果已经写入公共状态后处理。"])
      ])
    ]
  };

  window.JadeProgramPreview = Object.freeze({
    revision: 18,
    document: programDocument,
    terms: {
      procedure: { key: "procedure", label: "判定程序", category: "程序 · 基础结构", description: "一项行动从提出到产生结果所遵循的共同检查顺序。" },
      target: { key: "target", label: "目标", category: "程序 · 行动要素", description: "行动声明时被选择、并将在结算中受到影响的对象。" },
      timing: { key: "timing", label: "时机", category: "程序 · 行动要素", description: "规则允许行动或事件进入处理程序的时间位置。" },
      event: { key: "event", label: "事件", category: "对象 · 规则变化", description: "一次可被记录、响应和复核的规则变化。" },
      game: { key: "game", label: "一局游戏", category: "流程 · 顶层", description: "从建立初始状态到确认最终结果的完整游戏流程。" },
      round: { key: "round", label: "一轮", category: "流程 · 周期", description: "所有仍在游戏中的玩家依次执行一个回合所构成的周期。" },
      turn: { key: "turn", label: "一个回合", category: "流程 · 玩家行动", description: "一名玩家依序经过规定阶段的完整行动流程。" },
      phase: { key: "phase", label: "阶段", category: "流程 · 回合结构", description: "回合中具有固定进入顺序和结算边界的流程单位。" },
      player: { key: "player", label: "玩家", category: "对象 · 行动主体", description: "作出选择、操控角色并承担公开信息义务的参与者。" },
      health: { key: "health", label: "体力", category: "对象 · 角色属性", description: "衡量角色承受伤害的状态数值；不高于零时进入濒死程序。" },
      damage: { key: "damage", label: "伤害", category: "对象 · 事件", description: "使角色失去等量体力的事件，可以具有来源、属性与数值。" },
      state: { key: "state", label: "状态", category: "对象 · 持续信息", description: "持续改变对象行为、资格或可选范围的规则信息。" },
      card: { key: "card", label: "牌", category: "对象 · 游戏素材", description: "由牌名、类别、花色、点数与牌面说明共同定义的游戏对象。" },
      area: { key: "area", label: "区域", category: "对象 · 空间归属", description: "容纳对象并决定其公开性、控制关系与可执行移动的位置。" },
      move: { key: "move", label: "移动", category: "对象 · 区域变化", description: "对象离开来源区域并进入目标区域的完整变化。" },
      gain: { key: "gain", label: "获得", category: "对象 · 区域变化", description: "令一张或多张牌进入某名玩家手牌的移动。" },
      discard: { key: "discard", label: "弃置", category: "对象 · 区域变化", description: "令牌从当前区域进入弃牌堆的移动。" }
    }
  });
})();
