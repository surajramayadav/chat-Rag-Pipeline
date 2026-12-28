package com.ai.Ai.rag.controller;


import com.ai.Ai.rag.dto.QuestionRequest;
import com.ai.Ai.rag.dto.QuestionResponse;
import com.ai.Ai.rag.service.RagService;
import com.ai.Ai.response.Response;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.stereotype.Controller;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RequestParam;
import org.springframework.web.multipart.MultipartFile;


@Controller
@RequestMapping("/api/v1/rag")
public class RagController {

    @Autowired
    private RagService ragService;

    @PostMapping("/upload")
    public ResponseEntity<Response<String>> uploadDocs(@RequestParam("file") MultipartFile file){
    return new ResponseEntity<>(ragService.uploadFile(file), HttpStatus.CREATED);
    }

    @PostMapping("/ask")
    public ResponseEntity<Response<QuestionResponse>> askQuestions(@RequestBody QuestionRequest questionRequest){
        return new ResponseEntity<>(ragService.askQuestion(questionRequest),HttpStatus.OK);
    }
}
