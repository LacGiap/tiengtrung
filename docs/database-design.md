# Database Design - Chinese Learning AI

## 1. User Management

### users

Lưu thông tin tài khoản người dùng.

- id
- email
- password_hash
- full_name
- role
- is_active
- created_at
- updated_at

### user_profiles

Lưu thông tin dùng để cá nhân hóa quá trình học.

- id
- user_id
- current_level
- target_level
- learning_goal
- daily_minutes
- main_focus
- created_at
- updated_at

---

## 2. Learning Content

### courses

- id
- title
- description
- level
- is_published
- created_at

### lessons

- id
- course_id
- title
- objective
- order_index
- estimated_minutes
- created_at

### vocabularies

- id
- lesson_id
- hanzi
- pinyin
- meaning_vi
- example_zh
- example_pinyin
- example_vi

### grammar_points

- id
- lesson_id
- pattern
- explanation_vi
- example_zh
- example_pinyin
- example_vi

---

## 3. Quiz System

### quizzes

- id
- lesson_id
- title
- passing_score

### questions

- id
- quiz_id
- question_type
- prompt
- options
- correct_answer
- explanation
- order_index

### quiz_attempts

- id
- user_id
- quiz_id
- score
- correct_count
- total_questions
- started_at
- completed_at

### question_attempts

- id
- quiz_attempt_id
- question_id
- user_answer
- is_correct

---

## 4. Learning Analytics

### lesson_progress

- id
- user_id
- lesson_id
- status
- progress_percent
- started_at
- completed_at
- last_accessed_at

### vocabulary_mastery

- id
- user_id
- vocabulary_id
- mastery_score
- correct_count
- wrong_count
- next_review_at
- last_reviewed_at

---

## 5. AI Personalization

### learning_paths

- id
- user_id
- title
- description
- status
- generated_by
- created_at
- updated_at

### learning_path_items

- id
- learning_path_id
- lesson_id
- sequence_order
- reason
- planned_date
- status

### ai_conversations

- id
- user_id
- lesson_id
- created_at
- updated_at

### ai_messages

- id
- conversation_id
- role
- content
- created_at

### ai_recommendations

- id
- user_id
- recommendation_type
- title
- content
- reason
- accepted
- created_at