import { render, screen, within } from "@testing-library/react";
import { MESSAGES } from "@/lib/interview/messages";
import Transcript from "../Transcript";

const items = () => screen.getAllByRole("listitem");
const texts = () => items().map((li) => li.textContent);

const turns = [
  { question: "Why Node?", answer: "Async", score: 4, tip: "Name an example." },
  { question: "Why SQL?", answer: "Joins" },
  { question: "Blank?", answer: "  ", score: 9, tip: "no" },
  { question: "Why Go?" },
];

it("puts the score and then the tip after their answer, in the same list item", () => {
  render(<Transcript turns={turns} scores="ready" showBest={false} />);
  expect(texts()).toEqual([
    "Question 1: Why Node?Your answer: AsyncScore: 4/10Tip: Name an example.",
    "Question 2: Why SQL?Your answer: JoinsNot scored",
    "Question 3: Blank?",
    "Question 4: Why Go?",
  ]);
  expect(within(items()[0]).getByText("Name an example.")).toBeVisible();
  expect(screen.queryByText(MESSAGES.scoresUnavailable)).toBeNull();
});

it("says once that the scores could not be loaded, and keeps only the best lines", () => {
  const practice = [{ ...turns[0], bestScore: 7 }, turns[1]];
  render(<Transcript turns={practice} scores="unavailable" showBest />);
  expect(screen.getAllByText(MESSAGES.scoresUnavailable)).toHaveLength(1);
  expect(screen.queryByRole("alert")).toBeNull();
  expect(texts()).toEqual([
    "Question 1: Why Node?Your answer: AsyncBest: 7 / 10",
    "Question 2: Why SQL?Your answer: Joins",
  ]);
});

it("shows the best practice score with the tip and never a second score", () => {
  render(<Transcript turns={[{ ...turns[0], bestScore: 4 }, turns[1]]} scores="ready" showBest />);
  expect(texts()).toEqual([
    "Question 1: Why Node?Your answer: AsyncBest: 4 / 10Tip: Name an example.",
    "Question 2: Why SQL?Your answer: JoinsNot scored",
  ]);
});

it("says nothing about scores when they are switched off", () => {
  render(<Transcript turns={turns} scores={undefined} showBest={false} />);
  expect(texts().join()).not.toMatch(/score|tip/i);
});
