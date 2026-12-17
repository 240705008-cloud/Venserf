import {
  getConversations,
  getMessages,
  markConversationRead,
  sendMessage,
  startConversation,
} from "../services/social.js";
import { createAvatar } from "./media.js";

export function createChat(getProfile, onError) {
  const drawer = document.createElement("aside");
  drawer.className = "chat-drawer";
  drawer.id = "chatDrawer";
  drawer.setAttribute("aria-label", "Pesan Venserf");
  drawer.innerHTML = `
    <div class="chat-head">
      <h2>Pesan Venserf</h2>
      <button type="button" class="text-button" id="chatClose" aria-label="Tutup pesan">×</button>
    </div>
    <div class="chat-body">
      <div class="chat-list" id="chatList"></div>
      <div class="chat-thread" id="chatThread">
        <div class="chat-head">
          <button type="button" class="chat-back" id="chatBack">← Percakapan</button>
          <strong id="chatTitle"></strong>
        </div>
        <div class="chat-messages" id="chatMessages"></div>
        <form class="chat-form" id="chatForm">
          <input id="chatInput" type="text" maxlength="2000" placeholder="Tulis pesan..." aria-label="Isi pesan" />
          <button class="primary-button" type="submit">Kirim</button>
        </form>
      </div>
    </div>
  `;
  document.body.append(drawer);

  const list = drawer.querySelector("#chatList");
  const threadTitle = drawer.querySelector("#chatTitle");
  const messagesEl = drawer.querySelector("#chatMessages");
  const form = drawer.querySelector("#chatForm");
  const input = drawer.querySelector("#chatInput");
  let profile = null;
  let conversations = [];
  let activeId = null;
  let pollTimer = null;

  const report = (error) => {
    if (onError) onError(error);
    else console.error("Chat gagal:", error);
  };
  const counterpart = (conversation) => (
    profile?.role === "vendor"
      ? conversation.customer_name ?? "Pelanggan"
      : conversation.vendor_name ?? "Vendor"
  );

  function renderList() {
    list.replaceChildren();
    if (!conversations.length) {
      const empty = document.createElement("p");
      empty.className = "chat-empty";
      empty.textContent = "Belum ada percakapan. Mulai chat dari halaman vendor.";
      list.append(empty);
      return;
    }
    for (const conversation of conversations) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "chat-conversation";
      button.append(createAvatar(null, counterpart(conversation), "avatar avatar-sm"));
      const info = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = counterpart(conversation);
      const preview = document.createElement("small");
      preview.textContent = conversation.last_message?.body ?? "Belum ada pesan";
      info.append(name, preview);
      button.append(info);
      if (conversation.unread_count > 0) {
        const dot = document.createElement("span");
        dot.className = "unread-dot";
        dot.setAttribute("aria-label", `${conversation.unread_count} pesan belum dibaca`);
        button.append(dot);
      }
      button.addEventListener("click", () => openThread(conversation));
      list.append(button);
    }
  }

  async function refreshList() {
    try {
      conversations = await getConversations();
      renderList();
    } catch (error) {
      report(error);
    }
  }

  async function loadMessages() {
    if (!activeId) return;
    try {
      const messages = await getMessages(activeId);
      messagesEl.replaceChildren();
      if (!messages.length) {
        const empty = document.createElement("p");
        empty.className = "chat-empty";
        empty.textContent = "Belum ada pesan. Sapa vendor untuk mulai berdiskusi.";
        messagesEl.append(empty);
      }
      for (const message of messages) {
        const bubble = document.createElement("div");
        bubble.className = `chat-bubble${message.sender_id === profile?.id ? " mine" : ""}`;
        bubble.textContent = message.body;
        messagesEl.append(bubble);
      }
      messagesEl.scrollTop = messagesEl.scrollHeight;
    } catch (error) {
      report(error);
    }
  }

  async function openThread(conversation) {
    activeId = conversation.id;
    drawer.classList.add("thread-open");
    threadTitle.textContent = conversation.service_name
      ? `${counterpart(conversation)} · ${conversation.service_name}`
      : counterpart(conversation);
    await loadMessages();
    try {
      await markConversationRead(activeId);
    } catch (error) {
      report(error);
    }
    await refreshList();
  }

  function stopPolling() {
    if (pollTimer) {
      window.clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  async function open() {
    profile = await getProfile();
    if (!profile) {
      window.location.href = "/account.html#login";
      return;
    }
    drawer.classList.add("open");
    await refreshList();
    stopPolling();
    pollTimer = window.setInterval(refreshList, 6000);
  }

  function close() {
    drawer.classList.remove("open", "thread-open");
    activeId = null;
    stopPolling();
  }

  async function openWithVendor({ vendorId, vendorName, serviceId, orderId }) {
    profile = await getProfile();
    if (!profile) {
      window.location.href = "/account.html#login";
      return;
    }
    if (profile.role !== "customer") {
      report(new Error("Chat hanya tersedia untuk akun pelanggan."));
      return;
    }
    try {
      const conversation = await startConversation({ vendorId, serviceId, orderId });
      drawer.classList.add("open");
      await refreshList();
      await openThread({
        ...conversation,
        vendor_name: vendorName ?? conversation.vendor_name ?? "Vendor",
      });
      stopPolling();
      pollTimer = window.setInterval(refreshList, 6000);
    } catch (error) {
      report(error);
    }
  }

  drawer.querySelector("#chatClose").addEventListener("click", close);
  drawer.querySelector("#chatBack").addEventListener("click", () => {
    drawer.classList.remove("thread-open");
    activeId = null;
    refreshList();
  });
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const body = input.value.trim();
    if (!body || !activeId) return;
    input.value = "";
    try {
      await sendMessage(activeId, body);
      input.focus();
      await Promise.all([loadMessages(), refreshList()]);
    } catch (error) {
      input.value = body;
      report(error);
    }
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && drawer.classList.contains("open")) close();
  });

  return { open, close, openWithVendor, refresh: refreshList };
}
