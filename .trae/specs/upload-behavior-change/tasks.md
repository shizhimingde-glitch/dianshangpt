# Tasks

## Task 1: 修改前端上传逻辑
- [ ] Task 1.1: 修改 customUpload 函数，上传后返回 base64 数据而非写入磁盘
- [ ] Task 1.2: 确保上传后的 base64 数据暂存到表单字段
- [ ] Task 1.3: 修改 handleSubmit 保存时才写入文件夹

## Task 2: 修改后端保存逻辑
- [ ] Task 2.1: 修改保存产品的 API，接收 base64 图片数据
- [ ] Task 2.2: 在保存时写入文件夹

## Task 3: 测试验证
- [ ] Task 3.1: 测试上传后不保存就取消，文件不生成
- [ ] Task 3.2: 测试上传后保存，文件正确生成
