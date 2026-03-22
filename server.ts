const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const cors = require('cors');

const app = express();
app.use(cors());

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: "*",
    methods: ["GET", "POST"]
  }
});

const games = new Map();
const playerRooms = new Map();

const calculateWinner = (squares) => {
  const lines = [
    [0,1,2],[3,4,5],[6,7,8],
    [0,3,6],[1,4,7],[2,5,8],
    [0,4,8],[2,4,6]
  ];

  for (let [a,b,c] of lines) {
    if (squares[a] && squares[a] === squares[b] && squares[a] === squares[c]) {
      return { winner: squares[a], combo:[a,b,c] };
    }
  }

  return { winner:null, combo:null };
};

io.on('connection',(socket)=>{

  console.log("User connected:",socket.id);

  socket.on("create-game",({playerName})=>{

    const roomId = Math.random().toString(36).substring(2,8).toUpperCase();

    const game = {
      id:roomId,
      players:{
        X:socket.id,
        O:null
      },
      board:Array(9).fill(null),
      currentPlayer:"X",
      gameState:"waiting",
      scores:{X:0,O:0}
    };

    games.set(roomId,game);
    playerRooms.set(socket.id,roomId);

    socket.join(roomId);

    socket.emit("game-created",{
      roomId,
      playerSymbol:"X"
    });

  });

  socket.on("join-game",({roomId})=>{

    const id = roomId.toUpperCase();
    const game = games.get(id);

    if(!game) return socket.emit("error",{message:"Room not found"});
    if(game.players.O) return socket.emit("error",{message:"Room full"});

    game.players.O = socket.id;
    game.gameState = "playing";

    playerRooms.set(socket.id,id);
    socket.join(id);

    io.to(game.players.X).emit("game-start",{
      board:game.board,
      currentPlayer:"X",
      playerSymbol:"X"
    });

    io.to(game.players.O).emit("game-start",{
      board:game.board,
      currentPlayer:"X",
      playerSymbol:"O"
    });

  });

  socket.on("make-move",({roomId,index,symbol})=>{

    const id = roomId.toUpperCase();
    const game = games.get(id);

    if(!game || game.gameState !== "playing") return;
    if(game.board[index]) return;
    if(game.currentPlayer !== symbol) return;

    game.board[index] = symbol;

    const {winner,combo} = calculateWinner(game.board);

    if(winner){

      game.gameState = "finished";
      game.scores[winner]++;

      io.to(id).emit("game-over",{
        winner,
        combo,
        board:game.board,
        scores:game.scores,
        message:`Player ${winner} wins`
      });

      return;
    }

    if(game.board.every(c=>c!==null)){

      game.gameState="finished";

      io.to(id).emit("game-over",{
        winner:null,
        board:game.board,
        message:"Draw"
      });

      return;
    }

    game.currentPlayer = symbol === "X" ? "O" : "X";

    io.to(id).emit("move-made",{
      board:game.board,
      currentPlayer:game.currentPlayer
    });

  });

  socket.on("disconnect",()=>{

    const roomId = playerRooms.get(socket.id);

    if(roomId){
      socket.to(roomId).emit("player-disconnected",{message:"Opponent left"});
      games.delete(roomId);
    }

    playerRooms.delete(socket.id);

    console.log("Disconnected:",socket.id);
  });

});

server.listen(3001,()=>{
  console.log("Server running on port 3001");
});