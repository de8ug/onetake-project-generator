"use strict";

const REPORT_LIKE = /评论区有人说|点赞最高|我查的时候|总结一下/;

function countSpokenSentences(text) {
  return String(text || "")
    .split(/[。！？.!?]+/)
    .map((part) => part.trim())
    .filter(Boolean).length;
}

function captionQuota(sentenceCount) {
  return sentenceCount > 0 ? Math.ceil(0.8 * sentenceCount) : 0;
}

function readImageWidth(bytes) {
  if (!Buffer.isBuffer(bytes) || bytes.length < 24) return undefined;
  if (bytes.subarray(0, 8).equals(Buffer.from("89504e470d0a1a0a", "hex"))) {
    return bytes.readUInt32BE(16);
  }
  if (bytes[0] === 0xff && bytes[1] === 0xd8) {
    let offset = 2;
    while (offset + 9 < bytes.length) {
      if (bytes[offset] !== 0xff) break;
      const marker = bytes[offset + 1];
      const size = bytes.readUInt16BE(offset + 2);
      if (marker >= 0xc0 && marker <= 0xc3) return bytes.readUInt16BE(offset + 7);
      offset += 2 + size;
    }
  }
  if (bytes.toString("ascii", 0, 4) === "RIFF" && bytes.toString("ascii", 8, 12) === "WEBP") {
    const kind = bytes.toString("ascii", 12, 16);
    if (kind === "VP8X" && bytes.length >= 27) return bytes.readUIntLE(20, 3) + 1;
    if (kind === "VP8 " && bytes.length >= 30) return bytes.readUInt16LE(26) & 0x3fff;
    if (kind === "VP8L" && bytes.length >= 21) return (bytes.readUInt32LE(17) & 0x3fff) + 1;
  }
  return undefined;
}

function collectHints(plan, options = {}) {
  const hints = [];
  const language = plan.language ?? "zh";
  const parts = plan.mode === "whiteboard" ? plan.pages : plan.segments;
  if (!Array.isArray(parts)) return hints;

  if (plan.mode === "talkinghead") {
    for (const part of parts) {
      if (!part || !part.text) continue;
      const match = String(part.text).match(REPORT_LIKE);
      if (match) {
        hints.push(`Guidance: segment "${part.id}" reads like a recap (“${match[0]}”). Write in the creator's first person; recast other people's views as “可能有人说”, and avoid “评论区有人说”, “点赞最高”, “我查的时候”, or “总结一下”. See references/spoken-style.md.`);
      }
      const sentences = countSpokenSentences(part.text);
      const needed = captionQuota(sentences);
      const lines = part.captions?.mode === "off" ? [] : (part.captions?.lines || []);
      if (needed > 0 && lines.length < needed) {
        hints.push(`Guidance: segment "${part.id}" has ${sentences} spoken sentence(s) and ${lines.length} caption line(s); aim for at least ${needed} bilingual captions (about 0.8 per sentence), in speaking order. Captions should feel like subtitles without being a verbatim transcript.`);
      }
    }
  }

  const spoken = (parts || []).map((part) => part && part.text).filter(Boolean).join("\n");
  const pub = plan.publication;
  if (pub) {
    if (pub.hook) {
      const hook = pub.hook.trim();
      if (hook && spoken.includes(hook) && hook.length >= 12) {
        hints.push("Guidance: publication.hook should be a suspense line for the post, not a paste of the spoken script.");
      }
    } else if (plan.mode === "talkinghead") {
      hints.push("Guidance: add publication.hook (one suspense sentence) and publication.pinnedComment (a discussion comment that can be pinned). Do not paste the spoken script into the public copy.");
    }
    if (pub.description && spoken.includes(pub.description.trim()) && pub.description.trim().length >= 20) {
      hints.push("Guidance: publication.description should not paste the spoken script. Lead with a hook and 3–5 precise keyword tags.");
    }
  }

  const images = options.images || [];
  for (const image of images) {
    const width = image.width || (image.bytes ? readImageWidth(image.bytes) : undefined);
    if (Number.isFinite(width) && width < 1280) {
      hints.push(`Guidance: source image ${image.file || "assets/?"} is ${width}px wide; prefer official art or screenshots at width ≥1280 (use deviceScaleFactor=2 when capturing). Record the source URL in the source notes.`);
    }
  }
  return hints;
}

function emitHints(plan, options) {
  for (const hint of collectHints(plan, options)) console.error(hint);
}

module.exports = { countSpokenSentences, captionQuota, readImageWidth, collectHints, emitHints };
