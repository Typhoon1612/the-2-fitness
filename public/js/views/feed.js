import { api } from "../api.js";
import { timeAgo, today } from "../dates.js";
import { addButton, confirmDialog, openForm } from "../dialogs.js";
import { h, icon, iconButton, toast } from "../dom.js";
import { photoUrl } from "../photo.js";
import { avatar, nameOf } from "../shared.js";

const drafts = new Map(); // Unsent comments by post, so a refresh does not lose them.

export async function load(date, current) {
  // Reload as many pages as are already on screen.
  const wanted = current?.posts.length ?? 0;
  let result = await api("GET", "/posts");
  while (result.hasMore && result.posts.length < wanted) result = await nextPage(result);
  return result;
}

async function nextPage({ posts }) {
  const page = await api("GET", `/posts?before=${posts.at(-1).id}`);
  return { posts: [...posts, ...page.posts], hasMore: page.hasMore };
}

export function view(ctx, data) {
  async function showMore(event) {
    event.target.disabled = true;
    try {
      Object.assign(data, await nextPage(data));
    } catch (error) {
      toast(error.message);
    }
    ctx.redraw();
  }

  return h("div", { class: "feed" },
    h("div", { class: "page-head" }, h("h1", {}, "Our posts"), addButton("New post", () => postForm(ctx), "new-post")),
    data.posts.length === 0 && h("section", { class: "card empty-card" },
      h("h2", {}, "No posts yet"),
      h("p", { class: "muted" }, "Share a photo from your next workout. Only the two of you can see it.")),
    data.posts.map((post) => postCard(ctx, data, post)),
    data.hasMore && h("button", { type: "button", class: "button wide", key: "more", onclick: showMore }, "Show older posts"));
}

function postForm(ctx) {
  openForm({
    title: "New post",
    submitLabel: "Post",
    fields: [
      { name: "photo_id", label: "Photo", type: "photo" },
      { name: "caption", label: "Caption", type: "textarea", max: 2000 },
      { name: "workout", label: "Show what I ticked off today", type: "checkbox" },
    ],
    values: { workout: true },
    onSubmit: ({ workout, ...values }) => ctx.saveForm("POST", "/posts", { ...values, workout_day: workout ? today() : null }),
  });
}

function postCard(ctx, data, post) {
  const mine = post.user_id === ctx.user.id;
  const liked = post.liked_by.includes(ctx.user.id);

  function toggleLike() {
    post.liked_by = liked ? post.liked_by.filter((id) => id !== ctx.user.id) : [...post.liked_by, ctx.user.id];
    ctx.save(liked ? "DELETE" : "PUT", `/posts/${post.id}/like`);
  }
  function edit() {
    openForm({
      title: "Edit caption",
      fields: [{ name: "caption", label: "Caption", type: "textarea", max: 2000 }],
      values: post,
      onSubmit: (values) => ctx.saveForm("PATCH", `/posts/${post.id}`, values),
    });
  }
  async function remove() {
    if (!(await confirmDialog("Delete this post, with its photo and comments? This cannot be undone."))) return;
    data.posts = data.posts.filter((item) => item !== post);
    ctx.save("DELETE", `/posts/${post.id}`);
  }

  return h("article", { class: "card post" },
    h("header", { class: "post-head" },
      avatar(ctx, post.user_id),
      h("div", {}, h("strong", {}, nameOf(ctx, post.user_id)), h("span", { class: "muted small" }, timeAgo(post.created_at))),
      mine && h("div", { class: "edit-buttons" },
        iconButton("edit", "Edit caption", { key: `edit-post-${post.id}`, onclick: edit }),
        iconButton("trash", "Delete post", { key: `delete-post-${post.id}`, onclick: remove }))),
    post.photo_id && h("img", { class: "post-photo", src: photoUrl(post.photo_id), alt: post.caption || "Workout photo", loading: "lazy" }),
    h("div", { class: "post-body" },
      post.workout_note && h("span", { class: "pill" }, post.workout_note),
      post.caption && h("p", { class: "long-text" }, post.caption),
      h("div", { class: "post-actions" },
        h("button", {
          type: "button", class: "like", "aria-pressed": String(liked), "aria-label": liked ? "Unlike" : "Like",
          key: `like-${post.id}`, onclick: toggleLike,
        }, icon("heart")),
        post.liked_by.length > 0 && h("span", { class: "muted small" }, `Liked by ${post.liked_by.map((id) => nameOf(ctx, id)).join(" and ")}`)),
      post.comments.length > 0 && h("ul", { class: "comments" }, post.comments.map((comment) => commentRow(ctx, post, comment))),
      commentForm(ctx, post)));
}

function commentRow(ctx, post, comment) {
  async function remove() {
    if (!(await confirmDialog("Delete this comment?"))) return;
    post.comments = post.comments.filter((item) => item !== comment);
    ctx.save("DELETE", `/comments/${comment.id}`);
  }
  return h("li", {},
    h("p", {}, h("strong", {}, nameOf(ctx, comment.user_id)), " ", comment.body, " ", h("span", { class: "muted small" }, timeAgo(comment.created_at))),
    comment.user_id === ctx.user.id && iconButton("trash", "Delete comment", { key: `delete-comment-${comment.id}`, onclick: remove }));
}

function commentForm(ctx, post) {
  const input = h("input", {
    type: "text", maxlength: 1000, placeholder: "Add a comment…", "aria-label": "Add a comment", autocomplete: "off",
    key: `comment-${post.id}`, value: drafts.get(post.id) ?? "", oninput: () => drafts.set(post.id, input.value),
  });
  const send = h("button", { class: "text-button" }, "Send");
  async function submit(event) {
    event.preventDefault();
    if (!input.value.trim() || send.disabled) return;
    send.disabled = true;
    try {
      const body = input.value;
      await api("POST", `/posts/${post.id}/comments`, { body });
      if (drafts.get(post.id) === body) drafts.delete(post.id);
      await ctx.reload();
    } catch (error) {
      toast(error.message);
      send.disabled = false;
    }
  }
  return h("form", { class: "comment-form", onsubmit: submit }, input, send);
}
