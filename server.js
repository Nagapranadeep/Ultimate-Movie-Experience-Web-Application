const express = require("express");
const bcrypt = require("bcryptjs");
const sqlite3 = require("sqlite3").verbose();
const axios = require("axios");

const app = express();
app.use(express.json());

const db = new sqlite3.Database("database.db");

/* ===== DATABASE ===== */
db.serialize(() => {
  db.run(`CREATE TABLE IF NOT EXISTS users(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE,
    password TEXT,
    role TEXT DEFAULT 'user'
  )`);

  db.run(`CREATE TABLE IF NOT EXISTS ratings(
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    movie TEXT,
    rating INTEGER,
    user_id INTEGER
  )`);
});

/* ===== CONFIG ===== */
const TMDB_KEY = process.env.TMDB_KEY || "YOUR_TMDB_KEY"; // set env var TMDB_KEY before deploying
if (TMDB_KEY === "YOUR_TMDB_KEY") {
  console.warn("Warning: TMDB_KEY not set. Replace YOUR_TMDB_KEY or set TMDB_KEY env var.");
}

/* ===== AUTH ===== */
app.post("/register", async (req, res) => {
  const { username, password } = req.body;
  const hash = await bcrypt.hash(password, 10);

  db.run(
    "INSERT INTO users(username,password) VALUES(?,?)",
    [username, hash],
    (err) => {
      if (err) return res.json({ message: "User exists" });
      res.json({ message: "Registered" });
    }
  );
});

app.post("/login", (req, res) => {
  const { username, password } = req.body;

  db.get("SELECT * FROM users WHERE username= ?", [username], async (err, user) => {
    if (!user) return res.json({ message: "Invalid" });
    const valid = await bcrypt.compare(password, user.password);
    if (valid) res.json(user);
    else res.json({ message: "Invalid" });
  });
});

/* ===== MOVIE SEARCH ===== */
app.get("/movie/:name", async (req, res) => {
  try {
    const response = await axios.get(
      `https://api.themoviedb.org/3/search/movie?api_key=${TMDB_KEY}&query=${encodeURIComponent(req.params.name)}"
    );
    res.json(response.data.results[0]);
  } catch {
    res.json({ error: "Not found" });
  }
});

/* ===== RATE ===== */
app.post("/rate", (req, res) => {
  const { user_id, movie, rating } = req.body;

  db.run(
    "INSERT INTO ratings(movie,rating,user_id) VALUES(?,?,?)",
    [movie, rating, user_id],
    () => res.json({ message: "Rated" })
  );
});

/* ===== RECOMMEND ===== */
app.get("/recommend/:userId", (req, res) => {
  db.get(
    "SELECT movie FROM ratings WHERE user_id=? ORDER BY rating DESC LIMIT 1",
    [req.params.userId],
    async (err, row) => {
      if (!row) return res.json({ message: "Rate movies first" });

      const rec = await axios.get(
        `https://api.themoviedb.org/3/search/movie?api_key=${TMDB_KEY}&query=${encodeURIComponent(row.movie)}"
      );

      res.json(rec.data.results.slice(0, 5));
    }
  );
});

/* ===== SIMPLE FRONTEND BUILT-IN ===== */
app.get("/", (req, res) => {
  res.send(`
  <html>
  <head>
    <title>Movie AI Platform</title>
    <style>
      body{font-family:Arial;background:#121212;color:white;text-align:center;}
      input,button{padding:10px;margin:5px;}
      .card{margin:20px auto;padding:20px;width:400px;background:#1f1f1f;border-radius:10px;}
      img{width:100%;border-radius:10px;}
    </style>
  </head>
  <body>

  <h1>🎬 Movie AI Platform</h1>

  <input id="u" placeholder="Username">
  <input id="p" type="password" placeholder="Password">
  <button onclick="register()">Register</button>
  <button onclick="login()">Login</button>

  <br><br>

  <input id="movie" placeholder="Search Movie">
  <button onclick="search()">Search</button>
  <button onclick="recommend()">Recommend</button>

  <div id="result"></div>

  <script>
  let currentUser=null;

  async function register(){
    await fetch('/register',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({username:u.value,password:p.value})
    });
    alert("Registered");
  }

  async function login(){
    const res=await fetch('/login',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({username:u.value,password:p.value})
    });
    const data=await res.json();
    if(data.id){currentUser=data;alert("Logged in")}
    else alert("Invalid");
  }

  async function search(){
    const res=await fetch('/movie/'+movie.value);
    const data=await res.json();
    if(data.error) return alert("Not found");

    result.innerHTML=
      `<div class="card">
        <h2>${data.title}</h2>
        <img src="https://image.tmdb.org/t/p/w500${data.poster_path}">
        <p>${data.overview}</p>
        <button onclick="rate('${data.title}',5)">⭐ Rate 5</button>
      </div>`;
  }

  async function rate(name,val){
    if(!currentUser){return alert("Login first")}
    await fetch('/rate',{
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({user_id:currentUser.id,movie:name,rating:val})
    });
    alert("Rated");
  }

  async function recommend(){
    if(!currentUser){return alert("Login first")}
    const res=await fetch('/recommend/'+currentUser.id);
    const data=await res.json();
    if(data.message) return alert(data.message);

    result.innerHTML+="<h3>Recommended:</h3>";
    data.forEach(m=>{
      result.innerHTML+=`<p>${m.title}</p>`;
    });
  }
  </script>

  </body>
  </html>
  `);
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => console.log("Server running on port " + PORT));
