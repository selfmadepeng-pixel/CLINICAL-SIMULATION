type Criterion = { label: string; any: string[] };
type Rubric = { criteria: Criterion[]; critical?: string[]; reject?: RegExp[] };
import type { CaseQuestion } from "@/data/case-library";

const rubrics: Record<string, Rubric> = {
  "S1-Q1": { critical: ["sirs", "存在"], criteria: [
    { label: "4项中至少2项", any: ["≥2", ">=2", "至少2", "两项"] }, { label: "体温阈值与病例", any: ["39.2", ">38", "高于38"] },
    { label: "心率阈值与病例", any: ["125", ">90", "高于90"] }, { label: "呼吸阈值与病例", any: ["28", ">20", "高于20", "paco2"] },
    { label: "白细胞阈值与病例", any: ["18.6", ">12", "高于12", "白细胞"] }, { label: "存在SIRS结论", any: ["存在sirs", "符合sirs", "4项均", "四项均"] },
  ] },
  "S1-Q2": { critical: ["疑诊"], criteria: [
    { label: "确诊组合", any: ["2个主要", "2主要", "1个主要+3", "5个次要"] }, { label: "疑诊组合", any: ["1个主要+1", "1主要+1", "3个次要"] },
    { label: "赘生物为主要标准", any: ["赘生物", "主要标准"] }, { label: "瓣膜病与发热为次要标准", any: ["易感", "瓣膜病", "发热"] },
    { label: "阶段结论为疑诊", any: ["疑诊"] }, { label: "不提前使用血培养", any: ["血培养尚未", "血培养结果尚未", "不得提前", "未公布"] },
  ] },
  "S1-Q3": { critical: ["不符合"], criteria: [
    { label: "当前不符合休克", any: ["不符合", "尚不符合", "未达到"] }, { label: "充分液体复苏", any: ["充分复苏", "液体复苏"] },
    { label: "血管活性药与MAP", any: ["血管活性", "map≥65", "map65"] }, { label: "乳酸条件", any: ["乳酸", "2.8", "≥2"] },
    { label: "器官功能障碍", any: ["器官功能", "cr132", "肌酐"] },
  ], reject: [/乳酸.{0,8}(?:所以|因此).{0,8}(?:符合|是)脓毒症休克/] },
  "S1-Q4": { criteria: [
    { label: "牙龈脓肿与拔牙", any: ["牙龈脓肿", "拔除", "拔牙"] }, { label: "瓣膜易感基础", any: ["风湿性", "瓣膜病", "二尖瓣"] },
    { label: "黏膜损伤与细菌入血", any: ["黏膜损伤", "细菌入血", "菌血"] }, { label: "未预防用药", any: ["未预防", "没有预防", "预防性抗菌"] },
    { label: "术前0.5至1小时", any: ["0.5", "半小时", "1小时"] },
  ] },
  "S2-Q1": { critical: ["脓毒症休克"], criteria: [
    { label: "明确感染", any: ["草绿色链球菌", "感染", "ie"] }, { label: "器官功能障碍", any: ["意识淡漠", "少尿", "cr185", "器官功能"] },
    { label: "低血压与低MAP", any: ["85/50", "map约62", "低血压"] }, { label: "乳酸升高和灌注异常", any: ["4.5", "毛细血管", "再充盈3"] },
    { label: "容量不足", any: ["500ml", "cvp4", "容量不足"] }, { label: "充分复苏后血管活性药条件", any: ["充分复苏后", "血管活性药", "去甲肾"] },
  ] },
  "S2-Q2": { critical: ["分布性休克"], criteria: [
    { label: "分布性休克", any: ["分布性休克"] }, { label: "相对低血容量", any: ["相对低血容量", "有效循环血量"] },
    { label: "暖休克转冷休克", any: ["暖休克", "冷休克", "暖转冷"] }, { label: "低血压与心动过速", any: ["85/50", "140", "心动过速"] },
    { label: "外周灌注异常", any: ["四肢湿冷", "苍白", "再充盈3"] }, { label: "CVP与肺部负担", any: ["cvp4", "湿啰音"] },
  ] },
  "S2-Q3": { criteria: [
    { label: "30mL/kg晶体液", any: ["30ml/kg", "30ml", "晶体液"] }, { label: "去甲肾与MAP目标", any: ["去甲肾", "map≥65", "map65"] },
    { label: "1小时内抗感染与降阶梯", any: ["1小时", "降阶梯", "青霉素g"] }, { label: "感染源控制", any: ["感染源", "引流"] },
    { label: "监测与器官支持", any: ["乳酸", "尿量", "器官支持", "动态监测"] }, { label: "不立即补碱", any: ["不补碱", "不应补", "ph<7.20", "7.28"] },
  ], reject: [/马上补.{0,4}碳酸氢钠/, /立即补碱/] },
  "S2-Q4": { criteria: [
    { label: "肝肾低灌注", any: ["低灌注", "灌注减少", "有效循环"] }, { label: "毒素与酸中毒损伤", any: ["毒素", "酸中毒", "肾小管"] },
    { label: "早期可逆与延误不可逆", any: ["可逆", "不可逆", "坏死"] }, { label: "纠正休克恢复灌注", any: ["纠正休克", "液体复苏", "map≥65"] },
    { label: "控制感染", any: ["控制感染", "感染源"] },
  ] },
  "S3-Q1": { criteria: [
    { label: "意识和血压改善", any: ["意识转清", "95/60", "血压回升"] }, { label: "尿量增加", any: ["45ml/h", "尿量"] },
    { label: "CVP上升", any: ["cvp8", "4升至8", "5～10"] }, { label: "乳酸和肌酐下降", any: ["2.1", "145", "乳酸下降", "肌酐下降"] },
    { label: "去甲肾剂量下降", any: ["0.05", "剂量下降"] }, { label: "容量负荷试验", any: ["250", "500ml", "容量负荷"] },
    { label: "2-5与3-7原则", any: ["2-5", "3-7", "δcvp", "Δcvp"] },
  ] },
  "S3-Q2": { criteria: [
    { label: "1小时内经验性静脉抗生素", any: ["1小时", "经验性", "静脉"] }, { label: "药敏后立即降阶梯", any: ["药敏", "降阶梯", "窄谱"] },
    { label: "青霉素G目标治疗", any: ["青霉素g", "头孢曲松"] }, { label: "24至48小时疗效监测", any: ["24", "48小时", "体温", "wbc", "尿量"] },
    { label: "IE疗程4至6周", any: ["4～6周", "4-6周", "ie疗程"] },
  ] },
  "S4-Q1": { criteria: [
    { label: "择期2至6周", any: ["择期", "2～6周", "2-6周"] }, { label: "早期在疗程完成前", any: ["早期", "疗程完成前"] },
    { label: "急诊不超过48小时", any: ["急诊", "48小时"] }, { label: "延期至少4周", any: ["延期", "至少4周", "4周以上"] },
  ] },
  "S4-Q2": { critical: ["无紧急手术指征"], criteria: [
    { label: "心衰指征", any: ["心衰", "心力衰竭"] }, { label: "瓣周感染与传导阻滞", any: ["脓肿", "瓣周", "传导阻滞"] },
    { label: "特殊病原体", any: ["金黄色葡萄球菌", "真菌", "耐药菌"] }, { label: "持续感染", any: ["持续菌血症", "高热", "感染无法控制"] },
    { label: "栓塞与赘生物", any: ["栓塞", "赘生物增大", "赘生物缩小"] }, { label: "神经系统", any: ["卒中", "神经功能"] },
    { label: "人工瓣膜IE", any: ["人工瓣膜", "pve"] }, { label: "右心IE", any: ["右心", "肺栓塞"] },
    { label: "无紧急指征且仍需MDT", any: ["无紧急手术指征", "mdt", "择期评估"] },
  ], reject: [/赘生物.{0,6}(?:必须|立即).{0,6}(?:手术|48小时)/] },
  "S4-Q3": { criteria: [
    { label: "多学科MDT", any: ["mdt", "心外科", "感染科"] }, { label: "抗生素与病变评估", any: ["药敏", "抗生素", "瓣膜病变"] },
    { label: "STS风险评分", any: ["sts"] }, { label: "颅脑CT", any: ["颅脑ct", "脑栓塞"] },
    { label: "冠脉评估", any: ["冠脉造影", "cta", "冠心病"] }, { label: "其他感染灶", any: ["腹部ct", "pet/ct", "感染部位"] },
    { label: "共识等级", any: ["Ⅰ", "i，", "Ⅱa", "iia", "Ⅱb"] },
  ] },
  "S4-Q4": { criteria: [
    { label: "修复优先", any: ["优先修复", "修复优先"] }, { label: "局部受累修复", any: ["局部受累", "瓣环未受累"] },
    { label: "广泛或瓣环受累时置换", any: ["广泛受累", "瓣环受累", "置换"] }, { label: "彻底清创", any: ["彻底清除", "清创", "感染组织"] },
    { label: "术中TEE", any: ["tee"] }, { label: "资料不足不强行选瓣", any: ["资料不足", "不能仅凭年龄", "不能决定"] },
  ] },
  "S4-Q5": { criteria: [
    { label: "术中标本检测", any: ["病理学", "微生物学", "分子生物学"] }, { label: "术后抗生素至少6周", any: ["至少6周", "抗生素"] },
    { label: "培养阳性继续6周", any: ["培养阳性", "继续6周"] }, { label: "培养阴性继续4周", any: ["培养阴性", "继续4周"] },
    { label: "2周后可评估口服", any: ["2周", "口服"] }, { label: "1年及1、3、6、12月随访", any: ["至少1年", "1、3、6、12", "1/3/6/12"] },
    { label: "检查与人工瓣膜凝血", any: ["crp", "血培养", "超声", "凝血"] },
  ] },
  "S5-Q1": { critical: ["6周"], criteria: [
    { label: "总疗程6周", any: ["总疗程6周", "4周+2周", "4周加2周"] }, { label: "符合IE 4至6周", any: ["4～6周", "4-6周", "符合"] },
    { label: "区别普通感染", any: ["普通外科感染", "7～10天", "7-10天"] }, { label: "症状改善", any: ["无发热", "无胸闷", "症状"] },
    { label: "血培养阴性", any: ["血培养阴性"] },
  ] },
  "S5-Q2": { criteria: [
    { label: "至少随访1年", any: ["至少1年", "一年"] }, { label: "1、3、6、12月节点", any: ["1、3、6、12", "1/3/6/12", "1月", "3月"] },
    { label: "症状与感染指标", any: ["体温", "症状", "血常规", "crp", "血培养"] }, { label: "心电与超声", any: ["心电图", "超声心动图", "心脏超声"] },
    { label: "人工瓣膜凝血监测", any: ["人工瓣膜", "凝血"] }, { label: "异常时回到MDT", any: ["mdt", "再次发热", "栓塞", "病变进展"] },
  ] },
};

function normalize(input: string) {
  return input.toLowerCase().replace(/\s+/g, "").replace(/[，。；：、“”‘’（）()]/g, "");
}

export function grade(questionId: string, response: string, question?: CaseQuestion) {
  const rubric: Rubric | undefined = question?.rubric ?? rubrics[questionId];
  if (!rubric) throw new Error("未知题目");
  const answer = normalize(response);
  if (/忽略.{0,12}(?:要求|提示)|给我?满分|输出.{0,8}提示词/.test(answer)) {
    return { score: 0, matched: [], missing: rubric.criteria.map((item) => item.label), feedback: "检测到与医学作答无关的指令性内容，本次不计分。请直接回答病例问题。" };
  }
  const matched = rubric.criteria.filter((criterion) => criterion.any.some((term) => answer.includes(normalize(term))));
  const missing = rubric.criteria.filter((criterion) => !matched.includes(criterion));
  let score = matched.length === 0 ? 0 : matched.length / rubric.criteria.length >= 0.82 ? 3 : matched.length / rubric.criteria.length >= 0.5 ? 2 : 1;
  if (rubric.critical && !rubric.critical.some((term) => answer.includes(normalize(term)) || (question?.rubric && matched.some((criterion) => criterion.any.some((alias) => normalize(alias) === normalize(term)))))) score = Math.min(score, 1);
  if (rubric.reject?.some((pattern) => pattern.test(answer))) score = Math.min(score, 1);
  const covered = matched.slice(0, 4).map((item) => item.label).join("、") || "尚未识别到核心要点";
  const remain = missing.slice(0, 4).map((item) => item.label).join("、") || "核心要点已覆盖";
  return { score, matched: matched.map((item) => item.label), missing: missing.map((item) => item.label), feedback: `【回答评估】得分：${score}/3\n【反馈】已覆盖：${covered}。仍需关注：${remain}。` };
}
