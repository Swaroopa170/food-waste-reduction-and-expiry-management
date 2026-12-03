import supabase from "./supabase.js";

// ==========================================
// GLOBAL VARIABLES
// ==========================================

const main = document.querySelector(".container");
const backButton = document.querySelector("#backBtn");
const dashboardHTML = main.innerHTML;

let currentUser = null;


// ==========================================
// COMMON FUNCTIONS
// ==========================================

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


function showDashboard() {
  main.innerHTML = dashboardHTML;
  window.scrollTo(0, 0);
}


function showPage(title, subtitle, html) {
  main.innerHTML = `
    <h1>${escapeHTML(title)}</h1>
    <p class="subtitle">${escapeHTML(subtitle)}</p>

    <div class="feature-content">

      <button type="button" class="back-btn" id="homeButton">
        ← Dashboard
      </button>

      ${html}

    </div>
  `;

  window.scrollTo(0, 0);
}


// ==========================================
// CHECK RECEIVER LOGIN
// ==========================================

function hasReceiverId() {
  return Boolean(currentUser?.id);
}


function loginRequiredMessage() {
  return `
    <p class="message error">
      Your login ID could not be found.
      Please check that Swaroopa's login information
      contains the user's unique ID.
    </p>
  `;
}


// ==========================================
// DONOR ADDRESS
// ==========================================

function addressOf(food) {
  return [
    food.place || food.donor_place,
    food.district || food.donor_district,
    food.state || food.donor_state
  ].filter(Boolean).join(", ") || "Address not provided by donor";
}


// ==========================================
// DONOR GPS DIRECTIONS
// ==========================================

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


// ==========================================
// GET RECEIVER GPS LOCATION
// ==========================================

function getReceiverLocation() {

  return new Promise((resolve, reject) => {

    if (!navigator.geolocation) {
      reject(
        new Error("GPS is not supported by this browser.")
      );
      return;
    }

    navigator.geolocation.getCurrentPosition(

      position => {

        resolve({
          latitude: position.coords.latitude,
          longitude: position.coords.longitude
        });

      },

      error => {

        let message = "Unable to get your GPS location.";

        if (error.code === 1) {
          message = "Please allow location access to send your GPS location.";
        } else if (error.code === 2) {
          message = "Your GPS location is currently unavailable.";
        } else if (error.code === 3) {
          message = "GPS location request timed out. Please try again.";
        }

        reject(new Error(message));

      },

      {
        enableHighAccuracy: true,
        timeout: 15000,
        maximumAge: 0
      }

    );

  });

}


// ==========================================
// FOOD CARD
// ==========================================

function foodCard(
  food,
  showRequestButton = false,
  showDonorPhone = false
) {

  return `
    <article class="panel">

      ${food.image_url
        ? `<img src="${escapeHTML(food.image_url)}"
                alt="${escapeHTML(food.food_name)}">`
        : ""}

      <h3>${escapeHTML(food.food_name)}</h3>

      <p>
        <b>Donor:</b>
        ${escapeHTML(food.donor_name || "Not provided")}
      </p>

      ${showDonorPhone
        ? `<p>
             <b>Donor Phone:</b>
             ${escapeHTML(food.donor_phone || "Not provided")}
           </p>`
        : ""}

      <p>
        <b>Category:</b>
        ${escapeHTML(food.category || "Not provided")}
      </p>

      <p>
        <b>Food type:</b>
        ${escapeHTML(food.food_type || "Not specified")}
      </p>

      <p>
        <b>Quantity:</b>
        ${escapeHTML(food.quantity)} ${escapeHTML(food.unit || "")}
      </p>

      <p>
        <b>Prepared:</b>
        ${escapeHTML(formatDate(food.prepared_at))}
      </p>

      <p>
        <b>Expiry:</b>
        ${escapeHTML(formatDate(food.expiry_at))}
      </p>

      <p>
        <b>Pickup address:</b>
        ${escapeHTML(addressOf(food))}
      </p>

      <p>
        <b>Description:</b>
        ${escapeHTML(food.description || "Not provided")}
      </p>

      ${showRequestButton
        ? `<button type="button" data-request="${escapeHTML(food.id)}">
             Request this food
           </button>`
        : ""}

    </article>
  `;
}


// ==========================================
// AVAILABLE FOOD DONATIONS
// ==========================================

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
        Could not load donations:
        ${escapeHTML(error.message)}
      </p>
    `;

    return;
  }

  if (!data || data.length === 0) {

    list.innerHTML = `
      <p class="empty">
        No available food donations right now.
      </p>
    `;

    return;
  }

  list.innerHTML = data.map(food => foodCard(food, true)).join("");

  list.querySelectorAll("[data-request]").forEach(button => {

    button.onclick = () => {

      const food = data.find(
        item => String(item.id) === button.dataset.request
      );

      if (food) {
        showRequestForm(food);
      }

    };

  });

}


// ==========================================
// FOOD REQUEST FORM
// ==========================================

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

            <button type="submit">
              Send request
            </button>

          </form>

          <p id="requestMessage" class="message" hidden></p>

        </article>

      </div>
    `
  );


  const checkbox = document.querySelector("#otherCollector");

  checkbox.onchange = () => {

    document.querySelector("#collectorFields").hidden =
      !checkbox.checked;

  };


  document.querySelector("#requestForm").onsubmit = async event => {

    event.preventDefault();

    if (!hasReceiverId()) {
      showRequestMessage(
        "Your unique login ID is missing. Please check the login connection.",
        true
      );
      return;
    }

    const submitButton = event.currentTarget.querySelector(
      'button[type="submit"]'
    );

    const form = new FormData(event.currentTarget);

    const usingCollector = checkbox.checked;


    if (
      usingCollector &&
      (
        !String(form.get("collector_name") || "").trim() ||
        !String(form.get("collector_address") || "").trim() ||
        !String(form.get("collector_phone") || "").trim()
      )
    ) {

      showRequestMessage(
        "Enter the collector's name, address, and phone number.",
        true
      );

      return;
    }


    submitButton.disabled = true;
    submitButton.textContent = "Getting GPS location...";


    let receiverLocation;

    try {

      receiverLocation = await getReceiverLocation();

    } catch (error) {

      showRequestMessage(error.message, true);

      submitButton.disabled = false;
      submitButton.textContent = "Send request";

      return;

    }


    const request = {

      donation_id: food.id,

      donor_id: food.donor_id,

      receiver_id: currentUser.id,

      receiver_name:
        currentUser.user_metadata?.first_name ||
        currentUser.firstName ||
        currentUser.email ||
        "Receiver",

      collector_name:
        usingCollector
          ? String(form.get("collector_name")).trim()
          : null,

      collector_address:
        usingCollector
          ? String(form.get("collector_address")).trim()
          : null,

      collector_phone:
        usingCollector
          ? String(form.get("collector_phone")).trim()
          : null,

      receiver_latitude: receiverLocation.latitude,

      receiver_longitude: receiverLocation.longitude,

      status: "Pending"

    };


    submitButton.textContent = "Sending request...";


    const { error } = await supabase
      .from("food_requests")
      .insert(request);


    if (error) {

      showRequestMessage(
        `Request could not be saved: ${error.message}`,
        true
      );

      submitButton.disabled = false;
      submitButton.textContent = "Send request";

      return;
    }


    showRequestMessage(
      "Request sent successfully! Your GPS location has been shared with the donor.",
      false
    );

    submitButton.textContent = "Request sent";

  };

}


// ==========================================
// REQUEST MESSAGE
// ==========================================

function showRequestMessage(text, isError) {

  const message = document.querySelector("#requestMessage");

  message.hidden = false;

  message.className =
    `message ${isError ? "error" : "success"}`;

  message.textContent = text;

}


// ==========================================
// MY FOOD REQUESTS
// ==========================================

async function getMyRequests(
  statuses,
  title,
  subtitle,
  showMap = false
) {

  showPage(
    title,
    subtitle,

    `<div id="requestList" class="grid">
       <p class="empty">Loading requests...</p>
     </div>`
  );

  const list = document.querySelector("#requestList");

  if (!hasReceiverId()) {
    list.innerHTML = loginRequiredMessage();
    return;
  }

  const { data, error } = await supabase
    .from("food_requests")
    .select("*, donations(*)")
    .eq("receiver_id", currentUser.id)
    .in("status", statuses)
    .order("created_at", { ascending: false });


  if (error) {

    list.innerHTML = `
      <p class="message error">
        Could not load requests:
        ${escapeHTML(error.message)}
      </p>
    `;

    return;
  }


  if (!data || data.length === 0) {

    list.innerHTML = `
      <p class="empty">
        No matching food requests yet.
      </p>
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
          ? foodCard(
              request.donations,
              false,
              showDonorPhone
            )
          : "<p>Donation details unavailable.</p>"}


        <p>
          <b>Request status:</b>

          <span class="status ${
            request.status === "Rejected" ? "rejected" : ""
          }">

            ${escapeHTML(request.status)}

          </span>
        </p>


        ${showMap && request.donations
          ? directionsOf(request.donations)
          : ""}


        ${request.collector_name
          ? `
              <p>
                <b>Collector:</b>
                ${escapeHTML(request.collector_name)}
              </p>

              <p>
                <b>Collector Phone:</b>
                ${escapeHTML(request.collector_phone)}
              </p>

              <p>
                <b>Collector address:</b>
                ${escapeHTML(request.collector_address)}
              </p>
            `
          : ""}


        ${request.status === "Accepted"
          ? `
              <form class="collection-confirm-form" data-collect="${escapeHTML(request.id)}">
                <label>
                  Describe the food condition / collection details
                  <textarea name="collection_description"
                    maxlength="1000"
                    required
                    placeholder="Example: I collected the food safely. It was packed properly and was in good condition."></textarea>
                </label>
                <button type="submit">Mark as Collected</button>
              </form>
            `
          : ""}

        ${request.status === "Collected"
          ? `
              <p>
                <b>Collection description:</b>
                ${escapeHTML(request.collection_description || "Not provided")}
              </p>
              <p>
                <b>Your feedback:</b>
                ${escapeHTML(request.feedback || "Not submitted")}
              </p>

              ${
                request.rating
                  ? `<p class="stars">
                       ${"★".repeat(Number(request.rating))}
                     </p>`
                  : ""
              }
            `
          : ""}

      </article>

    `;

  }).join("");


  list.querySelectorAll("form[data-collect]").forEach(form => {

    form.onsubmit = async event => {

      event.preventDefault();

      const button = form.querySelector('button[type="submit"]');

      const description = String(
        new FormData(form).get("collection_description") || ""
      ).trim();

      if (!description) {
        alert("Please describe the food condition or collection details.");
        return;
      }

      if (!confirm("Have you actually collected this food?")) {
        return;
      }

      button.disabled = true;
      button.textContent = "Updating...";

      const { data: updatedRows, error: updateError } = await supabase
        .from("food_requests")
        .update({
          status: "Collected",
          collection_description: description
        })
        .eq("id", form.dataset.collect)
        .eq("receiver_id", currentUser.id)
        .eq("status", "Accepted")
        .select("id");

      if (updateError) {

        alert(`Could not mark as collected: ${updateError.message}`);

        button.disabled = false;
        button.textContent = "Mark as Collected";

        return;
      }

      if (!updatedRows || updatedRows.length === 0) {

        alert("The request was not updated. Refresh and try again.");

        button.disabled = false;
        button.textContent = "Mark as Collected";

        return;
      }

      const relatedDonationId = data.find(
        item => String(item.id) === String(form.dataset.collect)
      )?.donation_id;

      if (relatedDonationId) {

        const { error: donationUpdateError } = await supabase
          .from("donations")
          .update({ status: "Collected" })
          .eq("id", relatedDonationId);

        if (donationUpdateError) {

          console.error(
            "Donation status update failed:",
            donationUpdateError
          );

          alert(
            "The request is marked as collected, but the donation status could not be updated: " +
            donationUpdateError.message
          );

        } else {

          alert("Food marked as collected successfully.");

        }

      } else {

        alert("Food marked as collected successfully.");

      }

      getMyRequests(
        ["Collected"],
        "⭐ Received Food",
        "View food you have collected and your collection description."
      );

    };

  });

}


// ==========================================
// GIVE FEEDBACK
// ==========================================

async function showFeedback() {

  showPage(
    "💬 Give Feedback",
    "Share your opinion about food you have collected.",

    `<div id="feedbackList" class="grid">
       <p class="empty">Loading collected food...</p>
     </div>`
  );

  const list = document.querySelector("#feedbackList");

  if (!hasReceiverId()) {
    list.innerHTML = loginRequiredMessage();
    return;
  }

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
        Could not load collected food:
        ${escapeHTML(error.message)}
      </p>
    `;

    return;
  }


  if (!data || data.length === 0) {

    list.innerHTML = `
      <p class="empty">
        No collected food needs feedback.
      </p>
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

          <textarea
            name="feedback"
            required
            maxlength="1000"></textarea>

        </label>


        <button type="submit">
          Submit feedback
        </button>

      </form>

    </article>

  `).join("");


  list.querySelectorAll("form[data-feedback]").forEach(form => {

    form.onsubmit = async event => {

      event.preventDefault();

      const button = form.querySelector('button[type="submit"]');
      const values = new FormData(form);

      button.disabled = true;
      button.textContent = "Submitting...";

      const { error: updateError } = await supabase
        .from("food_requests")
        .update({

          rating: Number(values.get("rating")),

          feedback: String(values.get("feedback")).trim(),

          feedback_at: new Date().toISOString()

        })
        .eq("id", form.dataset.feedback)
        .eq("receiver_id", currentUser.id);


      if (updateError) {

        alert(
          `Feedback could not be saved: ${updateError.message}`
        );

        button.disabled = false;
        button.textContent = "Submit feedback";

        return;
      }


      alert("Feedback submitted successfully.");

      showFeedback();

    };

  });

}


// ==========================================
// DASHBOARD NAVIGATION
// ==========================================

main.addEventListener("click", event => {

  if (event.target.closest("#homeButton")) {

    showDashboard();

    return;
  }


  const button = event.target.closest("[data-page]");

  const card = event.target.closest(".card");


  const page =
    button?.dataset.page ||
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


// ==========================================
// BACK BUTTON
// ==========================================

backButton.onclick = () => {

  window.location.href = "food-management.html";

};


// ==========================================
// RECEIVER INITIALIZATION
// CONNECT TO SWAROOPA'S LOGIN
// ==========================================

async function initializeReceiver() {

  // First check whether Supabase Auth has a logged-in user.
  const { data: authData, error: authError } =
    await supabase.auth.getUser();

  if (authError) {
    console.warn("Supabase Auth check:", authError.message);
  }

  if (authData?.user) {

    currentUser = {
      id: authData.user.id,
      email: authData.user.email,
      firstName:
        authData.user.user_metadata?.first_name || "Receiver",
      user_metadata: authData.user.user_metadata || {}
    };

  } else {

    // Use the user who logged in through Swaroopa's login page.
    let savedUser = null;

    try {

      savedUser = JSON.parse(
        localStorage.getItem("loggedInUser") || "null"
      );

    } catch (error) {

      console.error("Could not read logged-in user:", error);

    }

    if (!savedUser) {

      // No logged-in user: return to Swaroopa's login page.
      window.location.replace("index.html");
      return;

    }

    // Use the existing unique ID from Swaroopa's login information.
    currentUser = {

      id:
        savedUser.id ||
        savedUser.user_id ||
        savedUser.uid ||
        null,

      email: savedUser.email || null,

      firstName:
        savedUser.firstName ||
        savedUser.first_name ||
        "Receiver",

      user_metadata: {
        first_name:
          savedUser.firstName ||
          savedUser.first_name ||
          "Receiver"
      }

    };

  }


  // Display the logged-in user's name.
  const welcome = document.querySelector("#welcome");

  if (welcome) {

    welcome.textContent =
      `Welcome, ${currentUser.firstName || "Receiver"}!`;

  }


  // Do not create a temporary receiver ID.
  if (!currentUser.id) {

    console.warn(
      "The logged-in user does not have a unique ID. " +
      "Food browsing is available, but requests, request history, " +
      "collection confirmation and feedback require the user's ID."
    );

  }

}


// ==========================================
// START RECEIVER DASHBOARD
// ==========================================

await initializeReceiver();