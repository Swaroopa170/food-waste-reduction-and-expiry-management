import supabase from "./supabase.js";

const main = document.querySelector(".container");
const backButton = document.querySelector("#backBtn");
const dashboardHTML = main.innerHTML;

let currentUser = null;

const escapeHTML = value =>
  String(value ?? "").replace(/[&<>"']/g, character => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  })[character]);

const formatDate = value =>
  value ? new Date(value).toLocaleString() : "Not provided";

function centerFifthCard() {
  const fifthCard = main.querySelector(".card:nth-child(5)");

  if (fifthCard) {
    fifthCard.style.gridColumn = "1 / -1";
    fifthCard.style.justifySelf = "center";
    fifthCard.style.width = "100%";
    fifthCard.style.maxWidth = "528px";
  }
}

function showDashboard() {
  main.innerHTML = dashboardHTML;
  centerFifthCard();
  window.scrollTo(0, 0);
}

function showPage(title, subtitle, html) {
  main.innerHTML = `
    <h1>${title}</h1>
    <p class="subtitle">${subtitle}</p>
    <div class="feature-content">
      <button type="button" class="back-btn" id="homeButton">
        ← Dashboard
      </button>
      ${html}
    </div>
  `;

  window.scrollTo(0, 0);
}

function addressOf(food) {
  return [
    food.place || food.donor_place,
    food.district || food.donor_district,
    food.state || food.donor_state
  ].filter(Boolean).join(", ") || "Address not provided by donor";
}

function directionsOf(food) {
  const lat = Number(food.donor_latitude);
  const lon = Number(food.donor_longitude);

  if (
    food.donor_latitude == null ||
    food.donor_longitude == null ||
    !Number.isFinite(lat) ||
    !Number.isFinite(lon)
  ) {
    return "<p>GPS coordinates are not available.</p>";
  }

  return `
    <a class="maplink"
       target="_blank"
       rel="noopener noreferrer"
       href="https://www.google.com/maps/dir/?api=1&destination=${lat},${lon}">
      Open GPS directions
    </a>
  `;
}

function foodCard(food, showRequestButton = false, showDonorPhone = false) {
  return `
    <article class="panel">
      ${food.image_url
        ? `<img src="${escapeHTML(food.image_url)}"
                alt="${escapeHTML(food.food_name)}">`
        : ""}

      <h3>${escapeHTML(food.food_name)}</h3>

      <p><b>Donor:</b> ${escapeHTML(food.donor_name || "Not provided")}</p>

      ${showDonorPhone
        ? `<p><b>Donor Phone:</b> ${escapeHTML(food.donor_phone || "Not provided")}</p>`
        : ""}

      <p><b>Category:</b> ${escapeHTML(food.category || "Not provided")}</p>
      <p><b>Food type:</b> ${escapeHTML(food.food_type || "Not specified")}</p>
      <p><b>Quantity:</b> ${escapeHTML(food.quantity)} ${escapeHTML(food.unit || "")}</p>
      <p><b>Prepared:</b> ${escapeHTML(formatDate(food.prepared_at))}</p>
      <p><b>Expiry:</b> ${escapeHTML(formatDate(food.expiry_at))}</p>
      <p><b>Pickup address:</b> ${escapeHTML(addressOf(food))}</p>
      <p><b>Description:</b> ${escapeHTML(food.description || "Not provided")}</p>

      ${showRequestButton
        ? `<button type="button" data-request="${escapeHTML(food.id)}">
             Request this food
           </button>`
        : ""}
    </article>
  `;
}

async function showAvailableFood() {
  showPage(
    "🍱 Available Food Donations",
    "Browse available food and view its details.",
    `<div id="foodList" class="grid">
       <p class="empty">Loading donations...</p>
     </div>`
  );

  const list = document.querySelector("#foodList");

  const { data, error } = await supabase
    .from("donations")
    .select("*")
    .eq("status", "Available")
    .order("created_at", { ascending: false });

  if (error) {
    list.innerHTML = `
      <p class="message error">
        Could not load donations: ${escapeHTML(error.message)}
      </p>
    `;
    return;
  }

  if (!data || data.length === 0) {
    list.innerHTML = `
      <p class="empty">No available food donations right now.</p>
    `;
    return;
  }

  list.innerHTML = data.map(food => foodCard(food, true)).join("");

  list.querySelectorAll("[data-request]").forEach(button => {
    button.onclick = () => {
      const food = data.find(
        item => String(item.id) === button.dataset.request
      );
      if (food) showRequestForm(food);
    };
  });
}

function showRequestForm(food) {
  showPage(
    "Request this Food",
    "Confirm your request and pickup details.",
    `
      <div class="grid">
        ${foodCard(food)}

        <article class="panel">
          <h3>Send a food request</h3>

          <form id="requestForm">
            <label>
              <input type="checkbox" id="otherCollector">
              A friend or relative will collect this food
            </label>

            <div id="collectorFields" hidden>
              <label>
                Collector name
                <input name="collector_name" type="text">
              </label>

              <label>
                Collector address
                <textarea name="collector_address"></textarea>
              </label>

              <label>
                Collector phone
                <input name="collector_phone" type="tel">
              </label>
            </div>

            <button type="submit">Send request</button>
          </form>

          <p id="requestMessage" class="message" hidden></p>
        </article>
      </div>
    `
  );

  const checkbox = document.querySelector("#otherCollector");

  checkbox.onchange = () => {
    document.querySelector("#collectorFields").hidden = !checkbox.checked;
  };

  document.querySelector("#requestForm").onsubmit = async event => {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const usingCollector = checkbox.checked;

    const request = {
      donation_id: food.id,
      donor_id: food.donor_id,
      receiver_id: currentUser.id,
      receiver_name:
        currentUser.user_metadata?.first_name || currentUser.email,
      collector_name: usingCollector ? form.get("collector_name") : null,
      collector_address: usingCollector ? form.get("collector_address") : null,
      collector_phone: usingCollector ? form.get("collector_phone") : null,
      status: "Pending"
    };

    if (
      usingCollector &&
      (!request.collector_name ||
       !request.collector_address ||
       !request.collector_phone)
    ) {
      showRequestMessage(
        "Enter the collector's name, address, and phone number.",
        true
      );
      return;
    }

    const { error } = await supabase
      .from("food_requests")
      .insert(request);

    if (error) {
      showRequestMessage(
        `Request could not be saved: ${error.message}`,
        true
      );
      return;
    }

    showRequestMessage("Request sent to the donor.", false);
  };
}

function showRequestMessage(text, isError) {
  const message = document.querySelector("#requestMessage");
  message.hidden = false;
  message.className = `message ${isError ? "error" : "success"}`;
  message.textContent = text;
}

async function getMyRequests(statuses, title, subtitle, showMap = false) {
  showPage(
    title,
    subtitle,
    `<div id="requestList" class="grid">
       <p class="empty">Loading requests...</p>
     </div>`
  );

  const list = document.querySelector("#requestList");

  const { data, error } = await supabase
    .from("food_requests")
    .select("*, donations(*)")
    .eq("receiver_id", currentUser.id)
    .in("status", statuses)
    .order("created_at", { ascending: false });

  if (error) {
    list.innerHTML = `
      <p class="message error">
        Could not load requests: ${escapeHTML(error.message)}
      </p>
    `;
    return;
  }

  if (!data || data.length === 0) {
    list.innerHTML = `
      <p class="empty">No matching food requests yet.</p>
    `;
    return;
  }

  list.innerHTML = data.map(request => {
    const showDonorPhone =
      request.status === "Accepted" ||
      request.status === "Collected";

    return `
      <article class="panel">
        ${request.donations
          ? foodCard(request.donations, false, showDonorPhone)
          : "<p>Donation details unavailable.</p>"}

        <p>
          <b>Request status:</b>
          <span class="status ${request.status === "Rejected" ? "rejected" : ""}">
            ${escapeHTML(request.status)}
          </span>
        </p>

        ${showMap && request.donations
          ? directionsOf(request.donations)
          : ""}

        ${request.collector_name
          ? `<p><b>Collector:</b> ${escapeHTML(request.collector_name)}</p>
             <p><b>Collector Phone:</b> ${escapeHTML(request.collector_phone)}</p>
             <p><b>Collector address:</b> ${escapeHTML(request.collector_address)}</p>`
          : ""}

        ${request.status === "Collected"
          ? `<p><b>Your feedback:</b> ${escapeHTML(request.feedback || "Not submitted")}</p>
             ${request.rating
               ? `<p class="stars">${"★".repeat(Number(request.rating))}</p>`
               : ""}`
          : ""}
      </article>
    `;
  }).join("");
}

async function showFeedback() {
  showPage(
    "💬 Give Feedback",
    "Share your opinion about food you have collected.",
    `<div id="feedbackList" class="grid">
       <p class="empty">Loading collected food...</p>
     </div>`
  );

  const list = document.querySelector("#feedbackList");

  const { data, error } = await supabase
    .from("food_requests")
    .select("*, donations(*)")
    .eq("receiver_id", currentUser.id)
    .eq("status", "Collected")
    .is("feedback", null)
    .order("created_at", { ascending: false });

  if (error) {
    list.innerHTML = `
      <p class="message error">
        Could not load collected food: ${escapeHTML(error.message)}
      </p>
    `;
    return;
  }

  if (!data || data.length === 0) {
    list.innerHTML = `
      <p class="empty">No collected food needs feedback.</p>
    `;
    return;
  }

  list.innerHTML = data.map(request => `
    <article class="panel">
      ${request.donations
        ? foodCard(request.donations, false, true)
        : ""}

      <form data-feedback="${escapeHTML(request.id)}">
        <label>
          Rating
          <select name="rating" required>
            <option value="">Choose a rating</option>
            <option value="5">★★★★★ Excellent</option>
            <option value="4">★★★★ Good</option>
            <option value="3">★★★ Okay</option>
            <option value="2">★★ Needs improvement</option>
            <option value="1">★ Poor</option>
          </select>
        </label>

        <label>
          Your feedback
          <textarea name="feedback" required maxlength="1000"></textarea>
        </label>

        <button type="submit">Submit feedback</button>
      </form>
    </article>
  `).join("");

  list.querySelectorAll("form[data-feedback]").forEach(form => {
    form.onsubmit = async event => {
      event.preventDefault();
      const values = new FormData(form);

      const { error: updateError } = await supabase
        .from("food_requests")
        .update({
          rating: Number(values.get("rating")),
          feedback: values.get("feedback"),
          feedback_at: new Date().toISOString()
        })
        .eq("id", form.dataset.feedback)
        .eq("receiver_id", currentUser.id);

      if (updateError) {
        alert(`Feedback could not be saved: ${updateError.message}`);
        return;
      }

      showFeedback();
    };
  });
}


// Handle clicks on the feature buttons and anywhere on each card.
// The main container stays in place while its contents are replaced.
main.addEventListener("click", event => {
  if (event.target.closest("#homeButton")) {
    showDashboard();
    return;
  }

  const button = event.target.closest("[data-page]");
  const card = event.target.closest(".card");

  const page = button?.dataset.page ||
    card?.querySelector("[data-page]")?.dataset.page;

  if (!page) return;

  switch (page) {
    case "available":
      showAvailableFood();
      break;

    case "received":
      getMyRequests(
        ["Collected"],
        "⭐ Received Food",
        "View food you have collected and feedback you submitted."
      );
      break;

    case "requests":
      getMyRequests(
        ["Pending", "Accepted", "Rejected"],
        "📩 My Food Requests",
        "See whether your requests are pending, accepted, or rejected."
      );
      break;

    case "ordered":
      getMyRequests(
        ["Accepted"],
        "🛵 Ordered Food",
        "View accepted food waiting for pickup and get directions.",
        true
      );
      break;

    case "feedback":
      showFeedback();
      break;
  }
});

backButton.onclick = () => {
  window.location.href = "food-management.html";
};


// Require login before opening the receiver module
const { data: authData, error: authError } = await supabase.auth.getUser();

if (authError || !authData.user) {
  alert("Please log in through the main website first.");
  window.location.replace("index.html");
} else {
  currentUser = authData.user;

  const savedUser = JSON.parse(
    localStorage.getItem("loggedInUser") || "null"
  );

  document.querySelector("#welcome").textContent =
    savedUser?.firstName
      ? `Welcome, ${savedUser.firstName}!`
      : "Welcome, Receiver!";
}