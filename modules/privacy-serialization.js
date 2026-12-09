"use strict";

function publicMarketplaceProduct(item = {}) {
  const { sellerPhone, buyerPhone, buyerEmail, address, accessToken, ...safe } = item;
  return safe;
}
function publicSellerSummary(item = {}) {
  const { phone, tokenHash, token, email, address, ...safe } = item;
  return safe;
}
function publicSocialPost(post = {}, author, comments = [], likes = 0) {
  return {
    id: post.id, text: post.text, mediaUrl: post.mediaUrl || null,
    visibility: "public", createdAt: post.createdAt,
    author: author ? { id: author.id, username: author.username, displayName: author.displayName } : null,
    comments: comments.map(c => ({ id: c.id, username: c.username || "Foydalanuvchi", text: c.text, createdAt: c.createdAt })),
    likes
  };
}
module.exports = { publicMarketplaceProduct, publicSellerSummary, publicSocialPost };
