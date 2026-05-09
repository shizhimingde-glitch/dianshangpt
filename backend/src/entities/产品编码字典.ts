import {
  Entity,
  PrimaryGeneratedColumn,
  Column,
} from "typeorm";

@Entity("产品编码字典")
export class 产品编码字典 {
  @PrimaryGeneratedColumn({ type: "bigint" })
  ID!: number;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  商品名称!: string;

  @Column({ type: "nvarchar", length: 500, nullable: true })
  商品编码!: string;
}
