import { useState } from "react";
import questions from "../content/moneyCheck.json";
import { t, tr, useGameStore } from "../store.js";

export default function KnowledgeCheck({ onComplete, final = false }) {
  const language = useGameStore((store) => store.language);
  const [answers, setAnswers] = useState({});
  const complete = questions.every((question) => Number.isInteger(answers[question.id]));

  function submit(event) {
    event.preventDefault();
    if (!complete) return;
    const score = questions.reduce((total, question) => total + (answers[question.id] === question.answer ? 1 : 0), 0);
    onComplete(score);
  }

  return (
    <section className={`pixel-window knowledge-check lang-${language.toLowerCase()} pop-in`}>
      <div className="window-title"><span>{final ? t("YEAR-END MONEY CHECK") : t("BEFORE YOUR FIRST YEAR")}</span></div>
      <form className="modal-body" onSubmit={submit}>
        <p className="place-hint">{t("Choose one answer for each question. Your result appears after you finish.")}</p>
        {questions.map((question, index) => (
          <fieldset className="check-question" key={question.id}>
            <legend>{index + 1}. {tr(question.question)}</legend>
            <div className="choice-list">
              {question.options.map((option, optionIndex) => (
                <button
                  className={`pixel-btn check-option${answers[question.id] === optionIndex ? " active" : ""}`}
                  type="button"
                  aria-pressed={answers[question.id] === optionIndex}
                  key={optionIndex}
                  onClick={() => setAnswers((current) => ({ ...current, [question.id]: optionIndex }))}
                >
                  {tr(option)}
                </button>
              ))}
            </div>
          </fieldset>
        ))}
        <button className="pixel-btn submit-btn start-btn" type="submit" disabled={!complete}>{t("FINISH CHECK")} ▸</button>
      </form>
    </section>
  );
}
