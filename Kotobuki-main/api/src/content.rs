use std::collections::{HashMap, HashSet};

use ammonia::Builder;
use axum::{extract::Json, Json as JsonResponse};
use pulldown_cmark::{html, Event, Options, Parser, Tag};
use serde::{Deserialize, Serialize};
use utoipa::ToSchema;
use validator::Validate;

use crate::errors::ApiError;
use crate::schemas::{Envelope, PreviewHeading, PreviewRequest, PreviewResponse};

pub const SANITIZER_VERSION: &str = "1";
const MAX_CONTENT_LENGTH: usize = 100_000;

/// 検証済みHTML (§6.6): 未検証HTMLと型で区別する。
/// HTML本文への挿入以外の用途 (属性・URL・JS・CSSへの埋め込み) に流用しない。
#[derive(Debug, Clone, Serialize, ToSchema)]
#[serde(transparent)]
#[schema(value_type = String)]
pub struct SanitizedHtml(String);

impl SanitizedHtml {
    pub fn as_str(&self) -> &str {
        &self.0
    }
}

#[derive(Debug, Deserialize, Validate, ToSchema)]
pub struct ContentRequest {
    #[validate(length(min = 1, max = 100_000))]
    pub content: String,
}

#[derive(Serialize, ToSchema)]
pub struct RenderResponse {
    html: SanitizedHtml,
    sanitized: bool,
    sanitizer_version: &'static str,
}

#[derive(Serialize, ToSchema)]
pub struct ValidationResponse {
    valid: bool,
    characters: usize,
}

#[utoipa::path(
    post,
    path = "/api/v1/content/render",
    request_body = ContentRequest,
    responses(
        (status = 200, description = "Markdown rendered and sanitized", body = RenderResponse),
        (status = 401, description = "Invalid service authentication"),
        (status = 422, description = "Invalid content")
    ),
    tag = "content"
)]
pub async fn render_content(
    Json(input): Json<ContentRequest>,
) -> Result<JsonResponse<RenderResponse>, ApiError> {
    validate(&input)?;
    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    options.insert(Options::ENABLE_TASKLISTS);
    let parser = Parser::new_ext(&input.content, options);
    let mut rendered = String::new();
    html::push_html(&mut rendered, parser);

    Ok(JsonResponse(RenderResponse {
        html: sanitize_html(&rendered),
        sanitized: true,
        sanitizer_version: SANITIZER_VERSION,
    }))
}

#[utoipa::path(
    post,
    path = "/api/v1/content/sanitize",
    request_body = ContentRequest,
    responses(
        (status = 200, description = "HTML sanitized", body = RenderResponse),
        (status = 401, description = "Invalid service authentication"),
        (status = 422, description = "Invalid content")
    ),
    tag = "content"
)]
pub async fn sanitize_content(
    Json(input): Json<ContentRequest>,
) -> Result<JsonResponse<RenderResponse>, ApiError> {
    validate(&input)?;
    Ok(JsonResponse(RenderResponse {
        html: sanitize_html(&input.content),
        sanitized: true,
        sanitizer_version: SANITIZER_VERSION,
    }))
}

#[utoipa::path(
    post,
    path = "/api/v1/content/validate",
    request_body = ContentRequest,
    responses(
        (status = 200, description = "Content is valid", body = ValidationResponse),
        (status = 401, description = "Invalid service authentication"),
        (status = 422, description = "Invalid content")
    ),
    tag = "content"
)]
pub async fn validate_content(
    Json(input): Json<ContentRequest>,
) -> Result<JsonResponse<ValidationResponse>, ApiError> {
    validate(&input)?;
    Ok(JsonResponse(ValidationResponse {
        valid: true,
        characters: input.content.chars().count(),
    }))
}

fn validate(input: &ContentRequest) -> Result<(), ApiError> {
    input.validate().map_err(|_| {
        ApiError::validation("Content must not be empty and must be at most 100,000 characters.")
    })?;
    if input.content.len() > MAX_CONTENT_LENGTH * 4 {
        return Err(ApiError::validation(
            "Content exceeds the maximum allowed size.",
        ));
    }
    Ok(())
}

fn sanitize_html(input: &str) -> SanitizedHtml {
    let tags: HashSet<&str> = [
        "h1",
        "h2",
        "h3",
        "h4",
        "p",
        "br",
        "hr",
        "strong",
        "em",
        "del",
        "ul",
        "ol",
        "li",
        "blockquote",
        "pre",
        "code",
        "a",
        "img",
        "table",
        "thead",
        "tbody",
        "tr",
        "th",
        "td",
    ]
    .into_iter()
    .collect();
    let mut attributes: HashMap<&str, HashSet<&str>> = HashMap::new();
    attributes.insert("a", ["href", "title"].into_iter().collect());
    attributes.insert(
        "img",
        ["src", "alt", "title", "width", "height"]
            .into_iter()
            .collect(),
    );
    attributes.insert("code", ["class"].into_iter().collect());
    attributes.insert("pre", ["class"].into_iter().collect());
    attributes.insert("th", ["colspan", "rowspan"].into_iter().collect());
    attributes.insert("td", ["colspan", "rowspan"].into_iter().collect());
    let schemes: HashSet<&str> = ["https", "mailto"].into_iter().collect();

    Builder::default()
        .tags(tags)
        .tag_attributes(attributes)
        .url_schemes(schemes)
        .url_relative(ammonia::UrlRelative::PassThrough)
        .link_rel(Some("noopener noreferrer"))
        .clean(input)
        .to_string()
        .into()
}

impl From<String> for SanitizedHtml {
    fn from(value: String) -> Self {
        Self(value)
    }
}

/* ---------- POST /content/preview (CONT-005) ---------- */
#[utoipa::path(
    post,
    path = "/api/v1/content/preview",
    request_body = PreviewRequest,
    responses(
        (status = 200, description = "Preview data with sanitized HTML", body = Envelope<PreviewResponse>),
        (status = 401, description = "Invalid service authentication"),
        (status = 422, description = "Invalid content")
    ),
    tag = "content"
)]
pub async fn preview_content(
    Json(input): Json<PreviewRequest>,
) -> Result<JsonResponse<Envelope<PreviewResponse>>, ApiError> {
    input.validate().map_err(|_| ApiError::validation("Content must not be empty and must be at most 100,000 characters."))?;
    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    let parser = Parser::new_ext(&input.content, options);

    let mut headings: Vec<PreviewHeading> = Vec::new();
    let mut first_paragraph = String::new();
    let mut in_heading: Option<u8> = None;
    let mut in_paragraph = false;
    let mut plain_chars = 0usize;
    for event in parser {
        match event {
            Event::Start(Tag::Heading { level, .. }) => {
                in_heading = Some(level as u8);
                headings.push(PreviewHeading { level: level as u8, text: String::new() });
            }
            Event::End(pulldown_cmark::TagEnd::Heading(_)) => in_heading = None,
            Event::Start(Tag::Paragraph) => in_paragraph = true,
            Event::End(pulldown_cmark::TagEnd::Paragraph) => in_paragraph = false,
            Event::Text(text) => {
                plain_chars += text.chars().count();
                if let Some(_) = in_heading {
                    if let Some(last) = headings.last_mut() {
                        last.text.push_str(&text);
                    }
                } else if in_paragraph && first_paragraph.len() < 200 {
                    first_paragraph.push_str(&text);
                }
            }
            _ => {}
        }
    }

    let mut rendered = String::new();
    html::push_html(&mut rendered, Parser::new_ext(&input.content, options));
    let excerpt: String = first_paragraph.chars().take(120).collect();

    Ok(JsonResponse(Envelope::ok(PreviewResponse {
        html: sanitize_html(&rendered).as_str().to_owned(),
        sanitized: true,
        sanitizer_version: SANITIZER_VERSION.to_owned(),
        reading_minutes: ((plain_chars as f64) / 350.0).ceil().max(1.0) as u32,
        excerpt,
        headings,
    })))
}

#[cfg(test)]
mod tests {
    use super::{sanitize_html, validate, ContentRequest};

    #[test]
    fn sanitizer_removes_scripts_handlers_and_javascript_urls() {
        let sanitized = sanitize_html(
            r#"<p onclick="alert(1)">hello</p><script>alert(1)</script><a href="javascript:alert(1)">bad</a>"#,
        );
        let sanitized = sanitized.as_str();
        assert!(!sanitized.contains("onclick"));
        assert!(!sanitized.contains("<script"));
        assert!(!sanitized.contains("javascript:"));
        assert!(sanitized.contains("<p>hello</p>"));
    }

    #[test]
    fn validator_rejects_empty_and_oversized_content() {
        assert!(validate(&ContentRequest {
            content: String::new()
        })
        .is_err());
        assert!(validate(&ContentRequest {
            content: "x".repeat(100_001),
        })
        .is_err());
    }

    #[test]
    fn sanitizer_keeps_allowed_markup_and_links() {
        let sanitized = sanitize_html(r#"<h2>Title</h2><a href="https://example.com">Read</a><img src="/media/m-1/a.webp" alt="x">"#);
        let sanitized = sanitized.as_str();
        assert!(sanitized.contains("<h2>Title</h2>"));
        assert!(sanitized.contains(r#"href="https://example.com""#));
        assert!(sanitized.contains("noopener"));
        assert!(sanitized.contains("/media/m-1/a.webp"));
    }
}
