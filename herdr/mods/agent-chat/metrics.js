// Copyright (c) 2026 Minchen Lee
// Licensed under the MIT License; the full text is in LICENSES/MIT.txt.
// Modified from the flockbook herdr-app mod.
//
// The chat's row sizes, in px: one set for the drawing (main.js) and the row height guess
// (estimate.js). Change a size here and both follow. Pure (no gpui): the node tests import it.

// Above and below a user or assistant row's content.
export const ROW_PAD_Y = 8;

// The user's bubble: at most BUBBLE_W of the column, padded inside.
export const BUBBLE_W = 0.78;
export const BUBBLE_PAD_X = 14;
export const BUBBLE_PAD_Y = 10;
// The bubble's outer width and its text's width, for a column `width` px wide.
export const bubbleWidth = (width) => Math.floor(width * BUBBLE_W);
export const bubbleTextWidth = (width) => bubbleWidth(width) - 2 * BUBBLE_PAD_X;

// A tool call's chip and the row's padding above and below.
export const CHIP_H = 28;
export const CHIP_PAD_Y = 6;
export const CHIP_ROW = CHIP_H + 2 * CHIP_PAD_Y;
// Open: the call's input and result show CHIP_GAP below the chip, OPEN_INDENT in from it.
export const CHIP_GAP = 4;
export const OPEN_INDENT = 12;

// Rows of one fixed height: a line of state ("The session ended.") and a permission card.
export const STATUS_H = 34;
export const CARD_ROW_H = 44;

// An image under a row's content: a box IMAGE_H high that the image fits in, IMAGE_GAP above it.
export const IMAGE_H = 240;
export const IMAGE_GAP = 8;
