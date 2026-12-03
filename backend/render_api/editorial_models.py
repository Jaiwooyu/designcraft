"""Versioned frontend and model-adapter contract. Coordinates are spread points."""

from typing import Annotated, Any, Generic, Literal, TypeVar
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, SecretStr, model_validator

Text = Annotated[str, Field(max_length=4096)]
ID = UUID


class Input(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class ProjectInput(Input):
    name: str = Field(min_length=1, max_length=256)


ReasoningEffort = Literal["auto", "none", "minimal", "low", "medium", "high", "xhigh", "max"]


class ModelCatalogInput(Input):
    expected_version: int = Field(ge=0)
    provider: Literal["openai", "anthropic"]
    api_key: SecretStr | None = Field(default=None, max_length=4096)


class ModelConnectionInput(ModelCatalogInput):
    model: str = Field(min_length=1, max_length=128, pattern=r"^[A-Za-z0-9._:-]+$")
    reasoning_effort: ReasoningEffort = "auto"


class ModelOption(BaseModel):
    id: str
    name: str
    reasoning_options: list[ReasoningEffort]


class ModelCatalog(BaseModel):
    models: list[ModelOption]


class ModelProviderState(BaseModel):
    id: Literal["openai", "anthropic"]
    name: str
    default_model: str
    model: str
    has_key: bool
    reasoning_effort: ReasoningEffort = "auto"
    reasoning_options: list[ReasoningEffort] = Field(default_factory=lambda: ["auto"])


class ModelConnectionState(BaseModel):
    version: int
    configured: bool
    provider: Literal["openai", "anthropic"] | None
    model: str | None
    reasoning_effort: ReasoningEffort = "auto"
    providers: list[ModelProviderState]
    error: str | None = None


class Photo(Input):
    asset_id: ID
    caption: Text = ""


class ArticleInput(Input):
    nas_issue: int | None = Field(default=None, ge=1, le=99999)
    title: str = Field(min_length=1, max_length=4096)
    subtitle: Text = ""
    body: str = Field(min_length=1, max_length=200_000)
    reporter: Text = ""
    importance: Literal["lead", "normal", "brief"] | None = None
    photos: list[Photo] = Field(default_factory=list, max_length=32)
    instructions: Text = ""


class ArticleUpdate(ArticleInput):
    expected_version: int = Field(ge=1)


class PolicyInput(Input):
    expected_version: int = Field(ge=0)
    text: str = Field(max_length=262_144)
    page_exceptions: dict[str, list[Text]] = Field(default_factory=dict, max_length=128)

    @model_validator(mode="after")
    def bounded_rules(self):
        lines = [
            s.strip()
            for s in self.text.splitlines()
            if s.strip() and not s.lstrip().startswith("#")
        ]
        if len(lines) > 512 or any(len(s) > 4096 for s in lines):
            raise ValueError("At most 512 active rules, each at most 4096 characters")
        if any(len(rules) > 512 for rules in self.page_exceptions.values()):
            raise ValueError("Too many page exceptions")
        return self


class Rect(Input):
    x: float = Field(ge=-100_000, le=100_000)
    y: float = Field(ge=-100_000, le=100_000)
    width: float = Field(gt=0, le=20_000)
    height: float = Field(gt=0, le=20_000)

    def bounds(self):
        return [self.x, self.y, self.x + self.width, self.y + self.height]


class TemplateInput(Input):
    name: str = Field(min_length=1, max_length=256)
    asset_id: ID
    guide: str = Field(default="", max_length=100_000)
    observations: dict[str, Any] = Field(default_factory=dict)
    analysis_id: ID | None = None
    page_index: int = Field(default=0, ge=0, le=999)
    printed_page: int | None = Field(default=None, ge=1, le=999)
    # Explicit names of editable objects; no proximity-based deletion of source content.
    replaceable_names: list[Text] = Field(default_factory=list, max_length=512)
    ad_slots: dict[str, Rect] = Field(default_factory=dict, max_length=32)
    ad_defaults: dict[str, bool] = Field(default_factory=dict, max_length=32)
    ad_slot_names: dict[str, list[Text]] = Field(default_factory=dict, max_length=32)

    @model_validator(mode="after")
    def ad_names(self):
        if not set(self.ad_defaults) <= set(self.ad_slots):
            raise ValueError("Advertising switches must refer to analyzed slots")
        if not set(self.ad_slot_names) <= set(self.ad_slots):
            raise ValueError("Ad object names must refer to defined slots")
        if sum(map(len, self.ad_slot_names.values())) > 512:
            raise ValueError("Too many ad objects")
        return self


class TemplateExtraction(Input):
    source_asset_id: ID
    page_index: int = Field(ge=0, le=999)
    printed_page: int = Field(ge=1, le=999)


class PagePreparation(Input):
    source_asset_id: ID
    page_numbers: list[Annotated[int, Field(ge=1, le=999)]] | None = Field(
        default=None, min_length=1, max_length=64
    )


class AdSwitches(Input):
    expected_version: int = Field(ge=1)
    enabled: dict[str, bool] = Field(max_length=32)


class AnalysisAsset(Input):
    analysis_id: ID
    filename: str = Field(min_length=1, max_length=256)


class Source(Input):
    asset_id: ID
    issue: int = Field(ge=1, le=999999)


class AnalysisInput(Input):
    sources: list[Source] = Field(min_length=1, max_length=16)


class PhotoDecision(Input):
    article_id: ID
    decision: Literal["use", "omit"]
    asset_ids: list[ID] = Field(default_factory=list, max_length=32)
    reason: Text = ""

    @model_validator(mode="after")
    def consistency(self):
        if (self.decision == "use") != bool(self.asset_ids):
            raise ValueError("use requires photos; omit requires an empty asset_ids list")
        if self.decision == "omit" and not self.reason.strip():
            raise ValueError("Record the reason for omitting photos")
        return self


class EditInput(Input):
    template_id: ID
    article_ids: list[ID] = Field(min_length=1, max_length=64)
    issue: int = Field(ge=1, le=999999)
    printed_page: int = Field(ge=1, le=999)
    section: str = Field(min_length=1, max_length=256)
    publication_date: str = Field(min_length=1, max_length=64)
    instructions: Text = ""
    # Every known slot is answered independently; no assumed two-ad limit.
    ads: dict[str, bool] = Field(default_factory=dict, max_length=32)
    ads_reviewed: bool = False
    photos: list[PhotoDecision] = Field(min_length=1, max_length=64)
    # Omitted/null uses all project fonts. An explicit list overrides that default.
    font_asset_ids: list[ID] | None = Field(default=None, max_length=128)
    auto_review: bool = True
    max_auto_attempts: int = Field(default=3, ge=1, le=5)


class Style(Input):
    # Null preserves the selected source style. Unstyled legacy plans retain 11/14 pt.
    paragraph_style: Text | None = None
    character_style: Text | None = None
    size: float | None = Field(default=None, ge=4, le=144)
    leading: float | None = Field(default=None, ge=4, le=200)
    font_family: str | None = Field(default=None, min_length=1, max_length=128)
    font_style: str | None = Field(default=None, min_length=1, max_length=128)
    tracking: float | None = Field(default=None, ge=-1000, le=1000)
    alignment: (
        Literal[
            "left",
            "center",
            "right",
            "leftJustified",
            "centerJustified",
            "rightJustified",
            "fullyJustified",
            "towardsSpine",
            "awayFromSpine",
        ]
        | None
    ) = None
    first_line_indent: float | None = Field(default=None, ge=-15552, le=15552)
    left_indent: float | None = Field(default=None, ge=0, le=15552)
    right_indent: float | None = Field(default=None, ge=0, le=15552)
    space_before: float | None = Field(default=None, ge=0, le=15552)
    space_after: float | None = Field(default=None, ge=0, le=15552)
    korean_char_breaks: bool | None = None
    word_space_min: float | None = Field(default=None, ge=0, le=10)
    word_space_desired: float | None = Field(default=None, ge=0, le=10)
    word_space_max: float | None = Field(default=None, ge=0, le=10)

    @model_validator(mode="after")
    def spacing_order(self):
        spacing = [self.word_space_min, self.word_space_desired, self.word_space_max]
        selected = [value for value in spacing if value is not None]
        if selected != sorted(selected):
            raise ValueError("Word spacing must satisfy min <= desired <= max")
        return self


class TextFrameOptions(Input):
    columns: int = Field(default=1, ge=1, le=40)
    gutter: float = Field(default=0, ge=0, le=15552)
    inset: float = Field(default=0, ge=0, le=15552)
    first_baseline: Literal["ascent", "capHeight", "leading", "xHeight", "emboxHeight", "fixed"] = (
        "ascent"
    )
    balance_columns: bool = False


class TextPlacement(Input):
    article_id: ID
    field: Literal["title", "subtitle", "body", "reporter", "caption"]
    photo_asset_id: ID | None = None
    frames: list[Rect] = Field(min_length=1, max_length=40)
    style: Style = Field(default_factory=Style)
    frame_options: TextFrameOptions = Field(default_factory=TextFrameOptions)


class PhotoPlacement(Input):
    article_id: ID
    asset_id: ID
    rect: Rect
    fitting: Literal["fillProportionally", "fitProportionally"] = "fillProportionally"


class IdentityPlacement(Input):
    field: Literal["issue", "printed_page", "section", "publication_date"]
    rect: Rect
    style: Style = Field(default_factory=Style)
    frame_options: TextFrameOptions = Field(default_factory=TextFrameOptions)


class Separator(Input):
    orientation: Literal["horizontal", "vertical"] = "horizontal"
    rect: Rect

    @model_validator(mode="after")
    def thin_rectangle(self):
        thickness = self.rect.height if self.orientation == "horizontal" else self.rect.width
        if thickness > 10:
            raise ValueError("Separator thickness must be at most 10 points")
        return self


class Plan(Input):
    expected_version: int = Field(ge=1)
    text: list[TextPlacement] = Field(min_length=1, max_length=512)
    photos: list[PhotoPlacement] = Field(default_factory=list, max_length=128)
    identity: list[IdentityPlacement] = Field(default_factory=list, max_length=4)
    separators: list[Separator] = Field(default_factory=list, max_length=128)
    rationale: Text = ""


class Revision(Input):
    expected_version: int = Field(ge=1)
    base_attempt: int | None = Field(default=None, ge=1, le=5)
    request: str = Field(min_length=1, max_length=16_000)


class ReviewItem(Input):
    key: str = Field(min_length=1, max_length=256)
    verdict: Literal["pass", "issue", "unmeasured"]
    evidence: str = Field(min_length=1, max_length=8192)


class Question(Input):
    id: str = Field(min_length=1, max_length=64, pattern=r"^[a-zA-Z0-9_-]+$")
    prompt: str = Field(min_length=1, max_length=4096)
    options: list[Text] = Field(default_factory=list, max_length=16)


class ClarificationRequest(Input):
    expected_version: int = Field(ge=1)
    questions: list[Question] = Field(min_length=1, max_length=16)


class Answers(Input):
    expected_version: int = Field(ge=1)
    answers: dict[str, Text] = Field(min_length=1, max_length=16)


class ReviewInput(Input):
    expected_version: int = Field(ge=1)
    pdf_visually_reviewed: bool
    items: list[ReviewItem] = Field(min_length=1, max_length=1024)
    notes: Text = ""


class Accept(Input):
    expected_version: int = Field(ge=1)
    attempt: int = Field(ge=1, le=5)
    acknowledge_remaining_issues: bool = False
    reason: Text = ""


Data = TypeVar("Data")


class Resource(BaseModel, Generic[Data]):
    id: str
    project_id: str
    kind: str
    version: int
    created_at: str
    updated_at: str
    data: Data


class ResourceList(BaseModel):
    items: list[Resource]
    total: int
    limit: int
    offset: int


class ArticleList(ResourceList):
    items: list[Resource[ArticleInput]]
    issues: list[int]
    has_unassigned: bool


class Event(BaseModel):
    sequence: int
    type: str
    at: str
    data: dict[str, Any]


class FileInfo(BaseModel):
    name: str
    size: int
    sha256: str
    download_url: str


class Output(BaseModel):
    model_config = ConfigDict(extra="allow")


class AssetData(Output):
    type: Literal["source", "template", "photo", "reference", "font", "article-package"]
    original_name: str
    entry: str
    size: int
    sha256: str


class ImportedArticle(BaseModel):
    id: str
    title: str
    source_path: str
    photo_count: int


class ArticleImportResult(BaseModel):
    package: Resource[AssetData]
    articles: list[ImportedArticle]
    photo_count: int
    warnings: list[str]


class PolicyData(Output):
    text: str
    rules: list[str]
    page_exceptions: dict[str, list[str]]
    origin: str


class AttemptData(Output):
    number: int
    status: Literal["queued", "running", "succeeded", "failed", "cancelled"]
    base_attempt: int | None = None
    plan: Plan
    files: list[FileInfo]
    error: str | None = None
    qa: dict[str, Any] | None = None
    review: ReviewInput | None = None
    origin: str | None = None
    visual_review: dict[str, Any] | None = None


class EditJobData(Output):
    status: Literal[
        "awaiting_plan",
        "awaiting_input",
        "queued",
        "running",
        "cancelling",
        "succeeded",
        "failed",
        "cancelled",
        "accepted",
    ]
    snapshot: dict[str, Any]
    attempts: list[AttemptData]
    accepted_attempt: int | None
    base_attempt: int | None
    revision_requests: list[Revision]
    model_status: Literal["configured", "unconfigured"]
    error: str | None
    pending_questions: list[Question] = Field(default_factory=list)
    clarifications: list[dict[str, Any]] = Field(default_factory=list)
    auto_review: dict[str, Any] | None = None


class AnalysisData(Output):
    status: Literal["queued", "running", "cancelling", "succeeded", "failed", "cancelled"]
    snapshot: dict[str, Any]
    files: list[FileInfo]
    result: dict[str, Any] | None = None
    error: str | None = None
