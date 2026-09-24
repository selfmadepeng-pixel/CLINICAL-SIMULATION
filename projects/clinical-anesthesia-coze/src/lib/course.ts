import { defaultCaseId, getAllQuestions, publicCase } from "@/data/case-library";

export const allQuestions = getAllQuestions(defaultCaseId);

export function getQuestion(questionId: string) {
  return allQuestions.find((question) => question.id === questionId);
}

export function publicCourse() {
  return publicCase(defaultCaseId);
}
