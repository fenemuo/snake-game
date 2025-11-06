// Classic Snake game logic separated into a JS file.
// Load after DOM so elements (canvas, buttons) exist.
window.addEventListener('load', () => {
  // DOM references
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  const scoreEl = document.getElementById('score');
  const restartBtn = document.getElementById('restart');

  // Grid configuration (size of one cell and number of cells)
  const cellSize = 20;
  const cols = Math.floor(canvas.width / cellSize);
  const rows = Math.floor(canvas.height / cellSize);

  // Read CSS variables for colors with fallbacks
  const css = getComputedStyle(document.documentElement);
  const foodColor = (css.getPropertyValue('--food') || '#ff5252').trim();
  const snakeColor = (css.getPropertyValue('--snake') || '#76ff03').trim();
  const obstacleColor = '#555'; // color for obstacles

  // Game state
  // Snake is an array of points; first element is the head
  let snake = [{ x: Math.floor(cols / 2), y: Math.floor(rows / 2) }];
  // Current movement direction (dx, dy) and queued nextDir to avoid instant reversals
  let dir = { x: 1, y: 0 };
  let nextDir = { x: 1, y: 0 };
  let food = null;           // current food position
  let score = 0;             // player score
  let speed = 100;           // milliseconds per tick
  let tickTimer = null;      // interval id for the game loop
  let running = true;        // paused/resumed state
  let gameOver = false;      // game over flag

  // Obstacles: stored as Set of "x,y" strings for O(1) lookup
  let obstacles = new Set();

  // add particles for small eat animation
  let particles = [];

  function spawnParticles(px, py, color) {
    for (let i = 0; i < 12; i++) {
      particles.push({
        x: px,
        y: py,
        vx: (Math.random() - 0.5) * 3,
        vy: (Math.random() - 0.6) * 3 - 1,
        life: 30 + Math.floor(Math.random() * 20),
        r: 1 + Math.random() * 2,
        color
      });
    }
  }

  function updateAndDrawParticles() {
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.08; // gravity
      p.life--;
      if (p.life <= 0) particles.splice(i, 1);
      else {
        ctx.globalAlpha = Math.max(0, p.life / 50);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = 1;
      }
    }
  }

  // rounded rectangle helper (cell coords -> pixel)
  function drawRoundedCell(cx, cy, color, radiusRatio = 0.3) {
    const px = cx * cellSize;
    const py = cy * cellSize;
    const w = cellSize - 2;
    const h = cellSize - 2;
    const r = Math.min(w, h) * radiusRatio;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(px + 1 + r, py + 1);
    ctx.arcTo(px + 1 + w, py + 1, px + 1 + w, py + 1 + h, r);
    ctx.arcTo(px + 1 + w, py + 1 + h, px + 1, py + 1 + h, r);
    ctx.arcTo(px + 1, py + 1 + h, px + 1, py + 1, r);
    ctx.arcTo(px + 1, py + 1, px + 1 + w, py + 1, r);
    ctx.closePath();
    ctx.fill();
  }

  // Draw the entire game (background, grid, food, snake, obstacles and optional overlay)
  // flash param is used to briefly mark the head on game over
  function draw(flash = false) {
    // clear & background gradient
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, 'rgba(12,18,28,0.9)');
    g.addColorStop(1, 'rgba(6,10,16,0.95)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // subtle vignette
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw obstacles with rounded look
    if (obstacles.size > 0) {
      for (const k of obstacles) {
        const [ox, oy] = k.split(',').map(Number);
        const grad = ctx.createLinearGradient(ox * cellSize, oy * cellSize, (ox + 1) * cellSize, (oy + 1) * cellSize);
        grad.addColorStop(0, '#666');
        grad.addColorStop(1, '#444');
        drawRoundedCell(ox, oy, grad, 0.25);
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(ox * cellSize + 2, oy * cellSize + 2, cellSize - 4, cellSize - 4);
      }
    }

    // Draw food as shiny circle
    if (food) {
      const fx = food.x * cellSize + cellSize / 2;
      const fy = food.y * cellSize + cellSize / 2;
      const rad = cellSize * 0.36;
      const rg = ctx.createRadialGradient(fx - rad * 0.3, fy - rad * 0.3, rad * 0.1, fx, fy, rad);
      rg.addColorStop(0, '#fff3');
      rg.addColorStop(0.2, '#ffb3b3');
      rg.addColorStop(0.6, foodColor);
      rg.addColorStop(1, '#880000');
      ctx.beginPath();
      ctx.fillStyle = rg;
      ctx.arc(fx, fy, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Draw snake with rounded segments and head glow
    for (let i = snake.length - 1; i >= 0; i--) {
      const p = snake[i];
      const px = p.x * cellSize + 1;
      const py = p.y * cellSize + 1;
      if (i === 0) {
        // head: glow + eye
        ctx.save();
        ctx.shadowColor = 'rgba(118,255,3,0.6)';
        ctx.shadowBlur = 12;
        drawRoundedCell(p.x, p.y, snakeColor, 0.35);
        ctx.restore();
        // eyes
        ctx.fillStyle = '#072';
        const eyeR = 2;
        const dirX = dir.x, dirY = dir.y;
        const ex = px + cellSize / 2 + dirX * 4 - 0.5;
        const ey = py + cellSize / 2 + dirY * 4 - 0.5;
        ctx.beginPath();
        ctx.arc(ex - 4, ey - 3, eyeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex + 2, ey - 3, eyeR, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const t = Math.max(0, 1 - (i / snake.length) * 0.75);
        const alpha = 0.45 + t * 0.55;
        ctx.globalAlpha = alpha;
        drawRoundedCell(p.x, p.y, `rgba(118,255,3,${alpha})`, 0.32);
        ctx.globalAlpha = 1;
      }
    }

    // score panel drawn on top-right
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    const sw = 120, sh = 34;
    ctx.fillRect(canvas.width - sw - 18, 12, sw, sh);
    ctx.fillStyle = '#dff8b7';
    ctx.font = '16px Inter, system-ui, Arial';
    ctx.textAlign = 'right';
    ctx.fillText('Score: ' + score, canvas.width - 22, 34);

    // draw & update particles
    updateAndDrawParticles();

    // If game over, draw an overlay message
    if (gameOver) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(0, canvas.height / 2 - 40, canvas.width, 80);
      ctx.fillStyle = 'white';
      ctx.font = '28px Inter, system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('Game Over — Press Restart', canvas.width / 2, canvas.height / 2 + 8);
    }
  }

  // Utility: key helpers
  const keyOf = p => `${p.x},${p.y}`;

  // Utility: pick a random free cell (not occupied by the snake or obstacles)
  function randFreeCell() {
    const occupied = new Set(snake.map(p => keyOf(p)));
    // include obstacles as occupied
    for (const k of obstacles) occupied.add(k);
    let tries = 0;
    while (tries++ < 10000) {
      const x = Math.floor(Math.random() * cols);
      const y = Math.floor(Math.random() * rows);
      const k = `${x},${y}`;
      if (!occupied.has(k)) return { x, y };
    }
    // If no free cell found (very long snake), return null
    return null;
  }

  // Place food at a random free location
  function placeFood() {
    food = randFreeCell();
  }

  // Place a given number of obstacles at free cells
  function placeObstacles(count = 10) {
    obstacles.clear();
    const occupied = new Set(snake.map(p => keyOf(p)));
    // ensure we don't place obstacle on initial snake or beyond available cells
    let placed = 0;
    let tries = 0;
    while (placed < count && tries++ < 10000) {
      const x = Math.floor(Math.random() * cols);
      const y = Math.floor(Math.random() * rows);
      const k = `${x},${y}`;
      if (occupied.has(k)) continue;
      if (obstacles.has(k)) continue;
      obstacles.add(k);
      placed++;
    }
  }

  // Add a single obstacle at a free location (used to increase difficulty)
  function addObstacle() {
   const cell = randFreeCell();
    if (cell) obstacles.add(keyOf(cell));
  }

  // Reset game state to initial values
  function reset() {
    snake = [{ x: Math.floor(cols / 2), y: Math.floor(rows / 2) }];
    dir = { x: 1, y: 0 };
    nextDir = { x: 1, y: 0 };
    food = null;
    score = 0;
    speed = 100;
    tickTimer && clearInterval(tickTimer);
    gameOver = false;
    running = true;
    obstacles.clear();
    // initial obstacle count (tune as desired)
    placeObstacles(8);
    placeFood();
    scoreEl.textContent = score;
    restartLoop();
    draw();
  }

  // Start or restart the interval-driven game loop
  function restartLoop() {
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = setInterval(tick, speed);
  }

  // Single tick of the game: update state then render
  function tick() {
    if (!running || gameOver) return;

    // Apply queued direction unless it's a direct 180° reversal
    if (!(nextDir.x === -dir.x && nextDir.y === -dir.y)) dir = nextDir;

    // Compute new head position
    const head = { x: snake[0].x + dir.x, y: snake[0].y + dir.y };

    // Wrap-around edges: allow snake to pass through walls
    head.x = (head.x + cols) % cols;
    head.y = (head.y + rows) % rows;


    const headKey = keyOf(head);

    // Collision with obstacle -> game over
    if (obstacles.has(headKey)) {
      endGame();
      return;
    }

    // Self-collision: check whether new head overlaps any part of snake
    for (let i = 0; i < snake.length; i++) {
      if (keyOf(snake[i]) === headKey) {
        endGame();
        return;
      }
    }

    // Move: add the new head to the front of the snake array
    snake.unshift(head);

    // Eating food: if head on food, increase score and speed, and spawn new food.
    // Otherwise remove tail to keep same length (move forward).
    if (food && head.x === food.x && head.y === food.y) {
      score += 1;
      // Gradually increase game speed; clamp to a minimum delay.
      speed = Math.max(40, speed - 2);
      clearInterval(tickTimer);
      tickTimer = setInterval(tick, speed);
      // place new food (avoids obstacles/snake)
      placeFood();
      scoreEl.textContent = score;
      // spawn particles when eating food: call in tick where food eaten
      // find location in pixels and spawn
      // modify the eating branch inside tick() to call spawnParticles:
      // (the original code already updates score; add below call after placeFood())
      //
      //    spawnParticles(head.x * cellSize + cellSize/2, head.y * cellSize + cellSize/2, foodColor);
      // Optionally increase obstacles as player scores (every 5 points add one)
      if (score % 5 === 0) addObstacle();
    } else {
      snake.pop();
    }

    // Render current state
    draw();
  }

  // End the game: stop the loop and set flags
  function endGame() {
    gameOver = true;
    running = false;
    clearInterval(tickTimer);
    // Draw one final frame indicating game over (flash head)
    draw(true);
  }

  // Draw the entire game (background, grid, food, snake, obstacles and optional overlay)
  // flash param is used to briefly mark the head on game over
  function draw(flash = false) {
    // clear & background gradient
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const g = ctx.createLinearGradient(0, 0, 0, canvas.height);
    g.addColorStop(0, 'rgba(12,18,28,0.9)');
    g.addColorStop(1, 'rgba(6,10,16,0.95)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // subtle vignette
    ctx.fillStyle = 'rgba(0,0,0,0.12)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // Draw obstacles with rounded look
    if (obstacles.size > 0) {
      for (const k of obstacles) {
        const [ox, oy] = k.split(',').map(Number);
        const grad = ctx.createLinearGradient(ox * cellSize, oy * cellSize, (ox + 1) * cellSize, (oy + 1) * cellSize);
        grad.addColorStop(0, '#666');
        grad.addColorStop(1, '#444');
        drawRoundedCell(ox, oy, grad, 0.25);
        ctx.strokeStyle = 'rgba(0,0,0,0.35)';
        ctx.lineWidth = 1;
        ctx.strokeRect(ox * cellSize + 2, oy * cellSize + 2, cellSize - 4, cellSize - 4);
      }
    }

    // Draw food as shiny circle
    if (food) {
      const fx = food.x * cellSize + cellSize / 2;
      const fy = food.y * cellSize + cellSize / 2;
      const rad = cellSize * 0.36;
      const rg = ctx.createRadialGradient(fx - rad * 0.3, fy - rad * 0.3, rad * 0.1, fx, fy, rad);
      rg.addColorStop(0, '#fff3');
      rg.addColorStop(0.2, '#ffb3b3');
      rg.addColorStop(0.6, foodColor);
      rg.addColorStop(1, '#880000');
      ctx.beginPath();
      ctx.fillStyle = rg;
      ctx.arc(fx, fy, rad, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.08)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }

    // Draw snake with rounded segments and head glow
    for (let i = snake.length - 1; i >= 0; i--) {
      const p = snake[i];
      const px = p.x * cellSize + 1;
      const py = p.y * cellSize + 1;
      if (i === 0) {
        // head: glow + eye
        ctx.save();
        ctx.shadowColor = 'rgba(118,255,3,0.6)';
        ctx.shadowBlur = 12;
        drawRoundedCell(p.x, p.y, snakeColor, 0.35);
        ctx.restore();
        // eyes
        ctx.fillStyle = '#072';
        const eyeR = 2;
        const dirX = dir.x, dirY = dir.y;
        const ex = px + cellSize / 2 + dirX * 4 - 0.5;
        const ey = py + cellSize / 2 + dirY * 4 - 0.5;
        ctx.beginPath();
        ctx.arc(ex - 4, ey - 3, eyeR, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(ex + 2, ey - 3, eyeR, 0, Math.PI * 2);
        ctx.fill();
      } else {
        const t = Math.max(0, 1 - (i / snake.length) * 0.75);
        const alpha = 0.45 + t * 0.55;
        ctx.globalAlpha = alpha;
        drawRoundedCell(p.x, p.y, `rgba(118,255,3,${alpha})`, 0.32);
        ctx.globalAlpha = 1;
      }
    }

    // score panel drawn on top-right
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    const sw = 120, sh = 34;
    ctx.fillRect(canvas.width - sw - 18, 12, sw, sh);
    ctx.fillStyle = '#dff8b7';
    ctx.font = '16px Inter, system-ui, Arial';
    ctx.textAlign = 'right';
    ctx.fillText('Score: ' + score, canvas.width - 22, 34);

    // draw & update particles
    updateAndDrawParticles();

    // If game over, draw an overlay message
    if (gameOver) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)';
      ctx.fillRect(0, canvas.height / 2 - 40, canvas.width, 80);
      ctx.fillStyle = 'white';
      ctx.font = '28px Inter, system-ui';
      ctx.textAlign = 'center';
      ctx.fillText('Game Over — Press Restart', canvas.width / 2, canvas.height / 2 + 8);
    }
  }

  // Keyboard controls:
  // - Arrow keys / WASD to move
  // - Space to pause/resume
  // - R to restart
  window.addEventListener('keydown', e => {
    // Prevent default actions for relevant keys (arrow keys, space)
    if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','w','a','s','d','W','A','S','D',' '].includes(e.key)) {
      e.preventDefault();
    }
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') nextDir = { x: 0, y: -1 };
    if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') nextDir = { x: 0, y: 1 };
    if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') nextDir = { x: -1, y: 0 };
    if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') nextDir = { x: 1, y: 0 };

    if (e.key === ' ') {
      // Toggle pause/resume
      running = !running;
    }
    if (e.key.toLowerCase() === 'r') reset();
  });

  // Simple click/tap control for mobile: click canvas quadrant to change direction
  canvas.addEventListener('click', (ev) => {
    const rect = canvas.getBoundingClientRect();
    const x = ev.clientX - rect.left;
    const y = ev.clientY - rect.top;
    const cx = canvas.width / 2, cy = canvas.height / 2;
    const dx = x - cx, dy = y - cy;
    // Determine dominant axis and set direction accordingly
    if (Math.abs(dx) > Math.abs(dy)) {
      nextDir = dx > 0 ? { x: 1, y: 0 } : { x: -1, y: 0 };
    } else {
      nextDir = dy > 0 ? { x: 0, y: 1 } : { x: 0, y: -1 };
    }
  });

  // Restart button handler
  restartBtn.addEventListener('click', reset);

  // Initialize starting obstacles, food, draw initial frame, and start the loop
  placeObstacles(8);
  placeFood();
  draw();
  restartLoop();
});