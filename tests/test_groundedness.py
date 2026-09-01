from app.config import Settings
from app.generation.groundedness import check_groundedness
from app.schemas import GroundednessLabel


def test_grounded_answer_scores_high():
    settings = Settings()
    context = ["Dogs need at least 30 minutes of exercise every day to remain healthy and happy."]
    answer = "Dogs need at least 30 minutes of exercise every day to remain healthy."
    result = check_groundedness(answer, context, settings)
    assert result.label == GroundednessLabel.grounded
    assert result.score > 0.8
    assert result.unsupported_sentences == []


def test_hallucinated_answer_is_flagged_ungrounded():
    settings = Settings()
    context = ["Dogs need at least 30 minutes of exercise every day to remain healthy and happy."]
    answer = "Dogs can fly to the moon and speak fluent French."
    result = check_groundedness(answer, context, settings)
    assert result.label == GroundednessLabel.ungrounded
    assert result.unsupported_sentences


def test_mixed_answer_is_partially_grounded():
    settings = Settings()
    context = ["Dogs need at least 30 minutes of exercise every day to remain healthy and happy."]
    answer = "Dogs need daily exercise. They can also fly to Mars on weekends."
    result = check_groundedness(answer, context, settings)
    assert result.label == GroundednessLabel.partially_grounded
    assert len(result.unsupported_sentences) == 1
    assert "Mars" in result.unsupported_sentences[0]


def test_explicit_hedge_counts_as_fully_grounded():
    settings = Settings()
    context = ["Some unrelated context."]
    answer = "I don't have enough information in the ingested documents to answer this question."
    result = check_groundedness(answer, context, settings)
    assert result.label == GroundednessLabel.grounded
    assert result.score == 1.0


def test_parenthetical_disclaimer_is_not_scored_as_a_claim():
    settings = Settings()
    context = ["Dogs need at least 30 minutes of exercise every day."]
    answer = (
        "Dogs need at least 30 minutes of exercise every day.\n\n"
        "(Note: this response was assembled directly from source text.)"
    )
    result = check_groundedness(answer, context, settings)
    assert result.label == GroundednessLabel.grounded
    assert result.unsupported_sentences == []


def test_empty_answer_is_ungrounded():
    settings = Settings()
    result = check_groundedness("", ["some context"], settings)
    assert result.label == GroundednessLabel.ungrounded
    assert result.score == 0.0
